import { and, eq, gt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requireAuth, type AppEnv } from "../auth/session";
import { db, schema } from "../db";
import { rateLimit } from "../lib/rate-limit";
import { acceptInvite, describeInvites, inviteByToken } from "../lib/invites";

const { invites } = schema;

/** Invitations for the signed-in user: the ones sent to their address, and ones opened from a link. */
export const inviteRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  .get("/", async (c) => {
    const user = c.get("user");
    const rows = await db
      .select()
      .from(invites)
      .where(and(sql`lower(${invites.email}) = ${user.email.toLowerCase()}`, gt(invites.expiresAt, new Date())))
      .orderBy(invites.createdAt);
    return c.json({ invites: await describeInvites(rows) });
  })

  .post("/:id/accept", async (c) => {
    const user = c.get("user");
    const [inv] = await db
      .select()
      .from(invites)
      .where(and(eq(invites.id, c.req.param("id")), sql`lower(${invites.email}) = ${user.email.toLowerCase()}`));
    if (!inv) throw new HTTPException(404, { message: "Invitation not found" });
    await acceptInvite(inv, user.id);
    return c.json({ ok: true, kind: inv.kind, cardId: inv.cardId, householdId: inv.householdId });
  })

  .post("/:id/decline", async (c) => {
    const user = c.get("user");
    await db
      .delete(invites)
      .where(and(eq(invites.id, c.req.param("id")), sql`lower(${invites.email}) = ${user.email.toLowerCase()}`));
    return c.json({ ok: true });
  })

  /** An invitation link, before accepting: what it's for. Rate-limited (links are guessable only by brute force). */
  .get("/link/:token", rateLimit({ windowMs: 60_000, max: 30 }), async (c) => {
    const inv = await inviteByToken(c.req.param("token"));
    const [described] = await describeInvites([inv]);
    if (!described) throw new HTTPException(404, { message: "This invitation link isn't valid any more." });
    return c.json({ invite: described });
  })

  .post("/link/:token/accept", rateLimit({ windowMs: 60_000, max: 30 }), async (c) => {
    const inv = await inviteByToken(c.req.param("token"));
    await acceptInvite(inv, c.get("user").id);
    return c.json({ ok: true, kind: inv.kind, cardId: inv.cardId, householdId: inv.householdId });
  });
