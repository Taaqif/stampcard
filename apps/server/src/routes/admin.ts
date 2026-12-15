import { adminUserCreate, adminUserPatch, householdInput, type Household } from "@stampcard/shared";
import { and, count, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { hashPassword } from "../auth/password";
import { requireAdmin, requireAuth, type AppEnv } from "../auth/session";
import { updateStatus } from "../lib/update-check";
import { db, schema } from "../db";
import { env } from "../env";
import { toUser } from "../lib/serialize";

const { users, households, cards, sessions } = schema;

async function listHouseholds(): Promise<Household[]> {
  const hs = await db.select().from(households).orderBy(households.name);
  const members = await db
    .select({ id: users.id, name: users.name, email: users.email, householdId: users.householdId })
    .from(users);
  return hs.map((h) => ({
    id: h.id,
    name: h.name,
    members: members.filter((m) => m.householdId === h.id).map(({ householdId: _, ...m }) => m),
  }));
}

async function adminCount() {
  const [r] = await db.select({ n: count() }).from(users).where(eq(users.role, "admin"));
  return r?.n ?? 0;
}

export const adminRoutes = new Hono<AppEnv>()
  .use(requireAuth, requireAdmin)

  .get("/users", async (c) => {
    const rows = await db.select().from(users).orderBy(users.createdAt);
    const counts = await db
      .select({ ownerId: cards.ownerId, n: count() })
      .from(cards)
      .where(isNull(cards.deletedAt))
      .groupBy(cards.ownerId);
    const byOwner = new Map(counts.map((r) => [r.ownerId, r.n]));
    return c.json({ users: rows.map((u) => ({ ...toUser(u), cardCount: byOwner.get(u.id) ?? 0 })) });
  })

  .post("/users", async (c) => {
    const input = adminUserCreate.parse(await c.req.json());
    const [exists] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${input.email}`);
    if (exists) throw new HTTPException(409, { message: "Email already in use" });
    const [u] = await db
      .insert(users)
      .values({ email: input.email, name: input.name, role: input.role, passwordHash: await hashPassword(input.password) })
      .returning();
    return c.json({ user: toUser(u!) }, 201);
  })

  .patch("/users/:id", async (c) => {
    const id = c.req.param("id");
    const patch = adminUserPatch.parse(await c.req.json());
    const [target] = await db.select().from(users).where(eq(users.id, id));
    if (!target) throw new HTTPException(404, { message: "User not found" });
    if (patch.role === "user" && target.role === "admin" && (await adminCount()) <= 1) {
      throw new HTTPException(400, { message: "Can't demote the last admin" });
    }
    const { password, ...rest } = patch;
    const [u] = await db
      .update(users)
      .set({ ...rest, ...(password ? { passwordHash: await hashPassword(password) } : {}), updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    if (password) await db.delete(sessions).where(eq(sessions.userId, id));
    return c.json({ user: toUser(u!) });
  })

  .delete("/users/:id", async (c) => {
    const id = c.req.param("id");
    if (id === c.get("user").id) throw new HTTPException(400, { message: "You can't delete yourself" });
    const [target] = await db.select().from(users).where(eq(users.id, id));
    if (!target) throw new HTTPException(404, { message: "User not found" });
    if (target.role === "admin" && (await adminCount()) <= 1) throw new HTTPException(400, { message: "Can't delete the last admin" });
    await db.delete(users).where(eq(users.id, id));
    return c.json({ ok: true });
  })

  .get("/households", async (c) => c.json({ households: await listHouseholds() }))

  .post("/households", async (c) => {
    const { name } = householdInput.parse(await c.req.json());
    const [h] = await db.insert(households).values({ name }).returning();
    return c.json({ household: { ...h!, members: [] } }, 201);
  })

  .patch("/households/:id", async (c) => {
    const { name } = householdInput.parse(await c.req.json());
    const [h] = await db.update(households).set({ name }).where(eq(households.id, c.req.param("id"))).returning();
    if (!h) throw new HTTPException(404, { message: "Household not found" });
    return c.json({ ok: true });
  })

  .delete("/households/:id", async (c) => {
    await db.delete(households).where(eq(households.id, c.req.param("id")));
    return c.json({ ok: true });
  })

  /** Is a newer release out? (Admins only: they are the ones who can update the server.) */
  .get("/update", async (c) => c.json(await updateStatus()))

  /** Effective configuration (read-only — settings come from the environment). Secrets redacted. */
  .get("/settings", async (c) => {
    const [stats] = await db
      .select({
        users: sql<number>`(select count(*) from ${users})::int`,
        cards: sql<number>`(select count(*) from ${cards} where ${cards.deletedAt} is null)::int`,
        households: sql<number>`(select count(*) from ${households})::int`,
        activeSessions: sql<number>`(select count(*) from ${sessions} where ${sessions.expiresAt} > now())::int`,
      })
      .from(sql`(select 1) as _`);
    return c.json({
      stats,
      settings: {
        INSTANCE_NAME: env.INSTANCE_NAME,
        PUBLIC_URL: env.PUBLIC_URL,
        SESSION_TTL_DAYS: env.SESSION_TTL_DAYS,
        MAX_UPLOAD_MB: env.MAX_UPLOAD_MB,
        LOGO_LOOKUP_ENABLED: env.LOGO_LOOKUP_ENABLED,
        UPDATE_CHECK_ENABLED: env.UPDATE_CHECK_ENABLED,
        AUTH_LOCAL_ENABLED: env.AUTH_LOCAL_ENABLED,
        AUTH_REGISTRATION_ENABLED: env.AUTH_REGISTRATION_ENABLED,
        OIDC_ENABLED: env.OIDC_ENABLED,
        OIDC_ISSUER: env.OIDC_ISSUER ?? null,
        OIDC_CLIENT_ID: env.OIDC_CLIENT_ID ?? null,
        OIDC_CLIENT_SECRET: env.OIDC_CLIENT_SECRET ? "••••••••" : null,
        OIDC_SCOPES: env.OIDC_SCOPES,
        OIDC_AUTO_REGISTER: env.OIDC_AUTO_REGISTER,
        OIDC_ADMIN_GROUP: env.OIDC_ADMIN_GROUP ?? null,
        OIDC_REDIRECT_URI: `${env.PUBLIC_URL}/api/auth/oidc/callback`,
        APP_REDIRECT_SCHEMES: env.APP_REDIRECT_SCHEMES,
      },
    });
  });

/** Non-admin view of the user's own household. */
export const householdRoutes = new Hono<AppEnv>().use(requireAuth).get("/", async (c) => {
  const user = c.get("user");
  if (!user.householdId) return c.json({ household: null });
  const [h] = await db.select().from(households).where(eq(households.id, user.householdId));
  const members = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(and(eq(users.householdId, user.householdId)));
  return c.json({ household: h ? { id: h.id, name: h.name, members } : null });
});
