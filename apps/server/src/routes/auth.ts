import {
  changePasswordInput,
  loginInput,
  registerInput,
  userPreferences,
  userPreferencesPatch,
  type PairingCode,
} from "@stampcard/shared";
import { randomInt } from "node:crypto";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { fakeVerify, hashPassword, verifyPassword } from "../auth/password";
import { beginLogin, completeLogin, type OidcIdentity } from "../auth/oidc";
import {
  clearSessionCookie,
  createSession,
  randomToken,
  readToken,
  requireAuth,
  setSessionCookie,
  sha256,
  type AppEnv,
  type UserRow,
} from "../auth/session";
import { db, schema } from "../db";
import { env } from "../env";
import { rateLimit } from "../lib/rate-limit";
import { toUser } from "../lib/serialize";

const isApp = (c: Context) => c.req.header("x-stampcard-client") === "app";

export async function issueSession(c: Context, user: UserRow) {
  const app = isApp(c);
  const { token, expiresAt } = await createSession(user.id, app ? "app" : "web", c.req.header("user-agent"));
  if (app) return c.json({ user: toUser(user), token, expiresAt: expiresAt.toISOString() });
  setSessionCookie(c, token, expiresAt);
  return c.json({ user: toUser(user) });
}

export async function userCount() {
  const [row] = await db.select({ n: count() }).from(schema.users);
  return row?.n ?? 0;
}

export async function registrationOpen() {
  return env.AUTH_LOCAL_ENABLED && (env.AUTH_REGISTRATION_ENABLED || (await userCount()) === 0);
}

const authLimiter = rateLimit({ windowMs: 15 * 60_000, max: 20 });

export const authRoutes = new Hono<AppEnv>()
  .post("/login", authLimiter, async (c) => {
    if (!env.AUTH_LOCAL_ENABLED) throw new HTTPException(403, { message: "Password login is disabled" });
    const { email, password } = loginInput.parse(await c.req.json());
    const [user] = await db
      .select()
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${email}`)
      .limit(1);
    if (!user?.passwordHash) {
      await fakeVerify(password);
      throw new HTTPException(401, { message: "Invalid email or password" });
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      throw new HTTPException(401, { message: "Invalid email or password" });
    }
    return issueSession(c, user);
  })

  .post("/register", authLimiter, async (c) => {
    if (!(await registrationOpen())) throw new HTTPException(403, { message: "Registration is closed" });
    const input = registerInput.parse(await c.req.json());
    const first = (await userCount()) === 0;
    const [existing] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(sql`lower(${schema.users.email}) = ${input.email}`);
    if (existing) throw new HTTPException(409, { message: "An account with that email already exists" });
    const [user] = await db
      .insert(schema.users)
      .values({
        email: input.email,
        name: input.name,
        passwordHash: await hashPassword(input.password),
        role: first ? "admin" : "user",
      })
      .returning();
    return issueSession(c, user!);
  })

  .post("/logout", async (c) => {
    const token = readToken(c);
    if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
    clearSessionCookie(c);
    return c.json({ ok: true });
  })

  .get("/me", requireAuth, (c) => c.json({ user: toUser(c.get("user")) }))

  .patch("/me/preferences", requireAuth, async (c) => {
    const user = c.get("user");
    const patch = userPreferencesPatch.parse(await c.req.json());
    const current = userPreferences.parse(user.preferences ?? {});
    // The custom order: the newest change wins (a phone syncing an older order after the web changed it is ignored).
    // Times past the server's clock count as now: a device with its clock ahead must not pin its order forever.
    if (patch.cardOrder) {
      const now = new Date().toISOString();
      const at = (t: string | null | undefined) => (t ? new Date(t).toISOString() : null);
      const clamp = (t: string | null) => (t && t > now ? now : t);
      const incoming = clamp(at(patch.cardOrderAt)) ?? now;
      const stored = clamp(at(current.cardOrderAt));
      if (stored && incoming < stored) {
        delete patch.cardOrder;
        delete patch.cardOrderAt;
      } else patch.cardOrderAt = incoming;
    }
    const preferences = { ...current, ...patch };
    const [updated] = await db
      .update(schema.users)
      .set({ preferences, updatedAt: new Date() })
      .where(eq(schema.users.id, user.id))
      .returning();
    return c.json({ user: toUser(updated!) });
  })

  .post("/password", requireAuth, async (c) => {
    if (!env.AUTH_LOCAL_ENABLED) throw new HTTPException(403, { message: "Password login is disabled" });
    const user = c.get("user");
    const input = changePasswordInput.parse(await c.req.json());
    if (user.passwordHash) {
      if (!input.currentPassword || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
        throw new HTTPException(400, { message: "Current password is incorrect" });
      }
    }
    await db
      .update(schema.users)
      .set({ passwordHash: await hashPassword(input.newPassword), updatedAt: new Date() })
      .where(eq(schema.users.id, user.id));
    // Sign out every other session.
    await db
      .delete(schema.sessions)
      .where(and(eq(schema.sessions.userId, user.id), sql`${schema.sessions.id} <> ${c.get("sessionId")}`));
    return c.json({ ok: true });
  })

  // ---------- OIDC ----------
  .get("/oidc/start", async (c) => {
    if (!env.OIDC_ENABLED) throw new HTTPException(404);
    const returnTo = c.req.query("return") ?? "web";
    if (returnTo !== "web" && !isAllowedAppRedirect(returnTo)) {
      throw new HTTPException(400, { message: "Invalid return target" });
    }
    const { url, state, nonce, codeVerifier } = await beginLogin();
    await db.insert(schema.authFlows).values({
      id: sha256(state),
      kind: "oidc_state",
      codeVerifier,
      nonce,
      returnTo,
      expiresAt: new Date(Date.now() + 10 * 60_000),
    });
    return c.redirect(url.href);
  })

  .get("/oidc/callback", async (c) => {
    if (!env.OIDC_ENABLED) throw new HTTPException(404);
    const fail = (msg: string) => c.redirect(`/login?error=${encodeURIComponent(msg)}`);
    const state = c.req.query("state");
    if (c.req.query("error")) return fail(c.req.query("error_description") ?? c.req.query("error")!);
    if (!state) return fail("Missing state");

    const [flow] = await db
      .delete(schema.authFlows)
      .where(
        and(
          eq(schema.authFlows.id, sha256(state)),
          eq(schema.authFlows.kind, "oidc_state"),
          gt(schema.authFlows.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!flow) return fail("Login expired, please try again");

    // Rebuild the callback URL from PUBLIC_URL so it matches redirect_uri behind a proxy.
    const callbackUrl = new URL(`${env.PUBLIC_URL}/api/auth/oidc/callback${new URL(c.req.url).search}`);

    let identity: OidcIdentity;
    try {
      identity = await completeLogin(callbackUrl, {
        state,
        nonce: flow.nonce!,
        codeVerifier: flow.codeVerifier!,
      });
    } catch (err) {
      console.error("OIDC callback failed:", err);
      return fail("Single sign-on failed");
    }

    let user: UserRow;
    try {
      user = await upsertOidcUser(identity);
    } catch (err) {
      return fail(err instanceof HTTPException ? err.message : "Could not sign in");
    }

    if (flow.returnTo && flow.returnTo !== "web") {
      // Mobile: hand back a one-time code the app exchanges for a bearer token.
      const code = randomToken();
      await db.insert(schema.authFlows).values({
        id: sha256(code),
        kind: "app_code",
        userId: user.id,
        expiresAt: new Date(Date.now() + 2 * 60_000),
      });
      const target = new URL(flow.returnTo);
      target.searchParams.set("code", code);
      return c.redirect(target.href);
    }

    const { token, expiresAt } = await createSession(user.id, "web", c.req.header("user-agent"));
    setSessionCookie(c, token, expiresAt);
    return c.redirect("/");
  })

  /**
   * Pair a phone from a signed-in browser: short one-time code (also shown as a QR code).
   * Works for every account type, including SSO-only ones.
   */
  .post("/pair", requireAuth, async (c) => {
    const code = pairingCode();
    const expiresAt = new Date(Date.now() + 5 * 60_000);
    await db.insert(schema.authFlows).values({
      id: sha256(normalizeCode(code)),
      kind: "app_code",
      userId: c.get("user").id,
      expiresAt,
    });
    return c.json<PairingCode>({ code, expiresAt: expiresAt.toISOString(), server: env.PUBLIC_URL });
  })

  /** Exchange a one-time code (pairing or mobile SSO) for an app bearer token. */
  .post("/exchange", authLimiter, exchangeCode)
  .post("/oidc/exchange", authLimiter, exchangeCode);

async function exchangeCode(c: Context) {
  const body = (await c.req.json().catch(() => ({}))) as { code?: unknown };
  if (typeof body.code !== "string") throw new HTTPException(400, { message: "Missing code" });
  const [flow] = await db
    .delete(schema.authFlows)
    .where(
      and(
        eq(schema.authFlows.id, sha256(normalizeCode(body.code))),
        eq(schema.authFlows.kind, "app_code"),
        gt(schema.authFlows.expiresAt, new Date()),
      ),
    )
    .returning();
  if (!flow?.userId) throw new HTTPException(400, { message: "Invalid or expired code" });
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, flow.userId));
  if (!user) throw new HTTPException(400, { message: "Invalid or expired code" });
  const { token, expiresAt } = await createSession(user.id, "app", c.req.header("user-agent"));
  return c.json({ user: toUser(user), token, expiresAt: expiresAt.toISOString() });
}

/** Unambiguous alphabet (no 0/O, 1/I/L). 8 chars ≈ 40 bits; single-use, 5 min, rate limited. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
function pairingCode() {
  const chars = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}
/** Long SSO codes pass through; typed pairing codes ignore case, spaces and dashes. */
function normalizeCode(code: string) {
  const compact = code.toUpperCase().replace(/[\s-]/g, "");
  return /^[2-9A-Z]{8}$/.test(compact) ? compact : code;
}

function isAllowedAppRedirect(uri: string) {
  try {
    const u = new URL(uri);
    return env.appRedirectSchemes.includes(u.protocol.replace(/:$/, "").toLowerCase());
  } catch {
    return false;
  }
}

async function upsertOidcUser(id: OidcIdentity): Promise<UserRow> {
  const roleFromGroups = env.OIDC_ADMIN_GROUP
    ? id.groups.includes(env.OIDC_ADMIN_GROUP)
      ? ("admin" as const)
      : ("user" as const)
    : undefined;

  const [bySubject] = await db.select().from(schema.users).where(eq(schema.users.oidcSubject, id.subject));
  if (bySubject) {
    if (roleFromGroups && roleFromGroups !== bySubject.role) {
      const [updated] = await db
        .update(schema.users)
        .set({ role: roleFromGroups, updatedAt: new Date() })
        .where(eq(schema.users.id, bySubject.id))
        .returning();
      return updated!;
    }
    return bySubject;
  }

  if (!id.email) throw new HTTPException(400, { message: "Your identity provider did not share an email address" });

  // Link to an existing local account only when the IdP vouches for the email.
  const [byEmail] = await db
    .select()
    .from(schema.users)
    .where(sql`lower(${schema.users.email}) = ${id.email}`);
  if (byEmail) {
    if (!id.emailVerified) {
      throw new HTTPException(403, { message: "An account with this email exists, but the email is not verified" });
    }
    if (byEmail.oidcSubject) throw new HTTPException(403, { message: "This account is linked to another identity" });
    const [updated] = await db
      .update(schema.users)
      .set({ oidcSubject: id.subject, role: roleFromGroups ?? byEmail.role, updatedAt: new Date() })
      .where(eq(schema.users.id, byEmail.id))
      .returning();
    return updated!;
  }

  if (!env.OIDC_AUTO_REGISTER) throw new HTTPException(403, { message: "No account exists for this user" });

  const first = (await userCount()) === 0;
  const [created] = await db
    .insert(schema.users)
    .values({
      email: id.email,
      name: id.name ?? id.email.split("@")[0]!,
      oidcSubject: id.subject,
      role: roleFromGroups ?? (first ? "admin" : "user"),
    })
    .returning();
  return created!;
}
