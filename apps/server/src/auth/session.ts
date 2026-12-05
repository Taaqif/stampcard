import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { db, schema } from "../db";
import { env } from "../env";

export const SESSION_COOKIE = "stampcard_session";

export type UserRow = typeof schema.users.$inferSelect;
export type AppEnv = { Variables: { user: UserRow; sessionId: string } };

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");

export async function createSession(userId: string, kind: "web" | "app", userAgent?: string | null) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000);
  await db.insert(schema.sessions).values({
    id: sha256(token),
    userId,
    kind,
    userAgent: userAgent?.slice(0, 300) ?? null,
    expiresAt,
  });
  return { token, expiresAt };
}

export function setSessionCookie(c: Context, token: string, expiresAt: Date) {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.secureCookies,
    sameSite: "Lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(c: Context) {
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: env.secureCookies });
}

/** Token from `Authorization: Bearer` (mobile) or session cookie (web). */
export function readToken(c: Context): string | undefined {
  const auth = c.req.header("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return getCookie(c, SESSION_COOKIE);
}

export async function resolveSession(token: string) {
  const id = sha256(token);
  const rows = await db
    .select({ user: schema.users, session: schema.sessions })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  // Touch at most once per hour; slide expiry.
  if (Date.now() - row.session.lastSeenAt.getTime() > 3_600_000) {
    await db
      .update(schema.sessions)
      .set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + env.SESSION_TTL_DAYS * 86_400_000) })
      .where(eq(schema.sessions.id, id));
  }
  return { user: row.user, sessionId: id };
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = readToken(c);
  const resolved = token ? await resolveSession(token) : null;
  if (!resolved) throw new HTTPException(401, { message: "Not signed in" });
  c.set("user", resolved.user);
  c.set("sessionId", resolved.sessionId);
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get("user").role !== "admin") throw new HTTPException(403, { message: "Admins only" });
  await next();
};

/**
 * Cookie-authenticated mutations must come from our own origin (CSRF defence in depth on top of SameSite=Lax).
 * Bearer-authenticated requests (mobile) are not subject to CSRF.
 */
export const csrfGuard: MiddlewareHandler = async (c, next) => {
  const method = c.req.method;
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
  if (c.req.header("authorization")?.toLowerCase().startsWith("bearer ")) return next();
  const origin = c.req.header("origin");
  if (origin) {
    const allowed = new Set([new URL(env.PUBLIC_URL).origin]);
    if (env.NODE_ENV === "development") allowed.add(new URL(c.req.url).origin);
    if (!allowed.has(origin)) throw new HTTPException(403, { message: "Cross-origin request blocked" });
  }
  await next();
};

export async function purgeExpired() {
  const now = new Date();
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now));
  await db.delete(schema.authFlows).where(lt(schema.authFlows.expiresAt, now));
}
