import { householdInput, householdInviteInput, memberRoleInput, type Household } from "@stampcard/shared";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requireAuth, type AppEnv } from "../auth/session";
import { db, schema } from "../db";
import { announce, householdCardIds, householdMemberIds, noteRevoked } from "../lib/access";
import { createInvite, pendingInvites } from "../lib/invites";

const { households, householdMembers, cardHouseholds, users, invites } = schema;

/** At most this many households per person (a guard for a public instance; plenty for a family). */
const MAX_HOUSEHOLDS = 50;

async function membership(householdId: string, userId: string) {
  const [m] = await db
    .select({ role: householdMembers.role })
    .from(householdMembers)
    .where(and(eq(householdMembers.householdId, householdId), eq(householdMembers.userId, userId)));
  if (!m) throw new HTTPException(404, { message: "Household not found" });
  return m.role;
}

async function requireManager(householdId: string, userId: string) {
  if ((await membership(householdId, userId)) !== "manager") throw new HTTPException(403, { message: "Only the household's managers can do that" });
}

async function managerCount(householdId: string) {
  const [r] = await db
    .select({ n: count() })
    .from(householdMembers)
    .where(and(eq(householdMembers.householdId, householdId), eq(householdMembers.role, "manager")));
  return r?.n ?? 0;
}

/** Someone leaves (or is removed): the household's cards go from their devices. */
async function removeMember(householdId: string, userId: string) {
  const cardIds = await householdCardIds(householdId);
  await db.delete(householdMembers).where(and(eq(householdMembers.householdId, householdId), eq(householdMembers.userId, userId)));
  await noteRevoked(cardIds.map((cardId) => ({ userId, cardId })));
}

/** The household goes; its members lose its cards (their own stay theirs). */
export async function deleteHousehold(householdId: string) {
  const [memberIds, cardIds] = await Promise.all([householdMemberIds(householdId), householdCardIds(householdId)]);
  await db.delete(households).where(eq(households.id, householdId));
  await noteRevoked(memberIds.flatMap((userId) => cardIds.map((cardId) => ({ userId, cardId }))));
}

async function loadHouseholds(userId: string): Promise<Household[]> {
  const mine = await db
    .select({ id: households.id, name: households.name, role: householdMembers.role })
    .from(householdMembers)
    .innerJoin(households, eq(households.id, householdMembers.householdId))
    .where(eq(householdMembers.userId, userId))
    .orderBy(sql`lower(${households.name})`);
  if (!mine.length) return [];
  const ids = mine.map((h) => h.id);
  const [members, cardCounts] = await Promise.all([
    db
      .select({ householdId: householdMembers.householdId, id: users.id, name: users.name, email: users.email, role: householdMembers.role })
      .from(householdMembers)
      .innerJoin(users, eq(users.id, householdMembers.userId))
      .where(inArray(householdMembers.householdId, ids))
      .orderBy(sql`lower(${users.name})`),
    db
      .select({ householdId: cardHouseholds.householdId, n: count() })
      .from(cardHouseholds)
      .innerJoin(schema.cards, eq(schema.cards.id, cardHouseholds.cardId))
      .where(and(inArray(cardHouseholds.householdId, ids), sql`${schema.cards.deletedAt} is null`))
      .groupBy(cardHouseholds.householdId),
  ]);
  const counts = new Map(cardCounts.map((r) => [r.householdId, r.n]));
  return Promise.all(
    mine.map(async (h) => ({
      id: h.id,
      name: h.name,
      role: h.role,
      members: members.filter((m) => m.householdId === h.id).map(({ householdId: _, ...m }) => m),
      invites: h.role === "manager" ? await pendingInvites({ householdId: h.id }) : [],
      cardCount: counts.get(h.id) ?? 0,
    })),
  );
}

export const householdRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  .get("/", async (c) => c.json({ households: await loadHouseholds(c.get("user").id) }))

  /** A new household, with its creator as manager. */
  .post("/", async (c) => {
    const user = c.get("user");
    const { name } = householdInput.parse(await c.req.json());
    const [n] = await db.select({ n: count() }).from(householdMembers).where(eq(householdMembers.userId, user.id));
    if ((n?.n ?? 0) >= MAX_HOUSEHOLDS) throw new HTTPException(400, { message: `You can be in up to ${MAX_HOUSEHOLDS} households` });
    const [h] = await db.insert(households).values({ name }).returning();
    await db.insert(householdMembers).values({ householdId: h!.id, userId: user.id, role: "manager" });
    return c.json({ households: await loadHouseholds(user.id), id: h!.id }, 201);
  })

  .patch("/:id", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    await requireManager(id, user.id);
    const { name } = householdInput.parse(await c.req.json());
    await db.update(households).set({ name }).where(eq(households.id, id));
    await announce(await householdCardIds(id)); // apps show the household's name on its cards
    return c.json({ households: await loadHouseholds(user.id) });
  })

  .delete("/:id", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    await requireManager(id, user.id);
    await deleteHousehold(id);
    return c.json({ households: await loadHouseholds(user.id) });
  })

  /** Invite someone by email (managers). The link is only in this answer: it's stored hashed. */
  .post("/:id/invites", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    await requireManager(id, user.id);
    const { email, role } = householdInviteInput.parse(await c.req.json());
    if (email === user.email.toLowerCase()) throw new HTTPException(400, { message: "That's your own address" });
    const { url } = await createInvite({ kind: "household", targetId: id, email, role, invitedBy: user.id });
    return c.json({ households: await loadHouseholds(user.id), url }, 201);
  })

  .delete("/:id/invites/:inviteId", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    await requireManager(id, user.id);
    await db.delete(invites).where(and(eq(invites.id, c.req.param("inviteId")), eq(invites.householdId, id)));
    return c.json({ households: await loadHouseholds(user.id) });
  })

  .patch("/:id/members/:userId", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    const target = c.req.param("userId");
    await requireManager(id, user.id);
    const { role } = memberRoleInput.parse(await c.req.json());
    const current = await membership(id, target);
    if (current === "manager" && role !== "manager" && (await managerCount(id)) <= 1) {
      throw new HTTPException(400, { message: "A household needs a manager. Make someone else a manager first." });
    }
    await db.update(householdMembers).set({ role }).where(and(eq(householdMembers.householdId, id), eq(householdMembers.userId, target)));
    await announce(await householdCardIds(id)); // their apps pick up what they may now do with each card
    return c.json({ households: await loadHouseholds(user.id) });
  })

  /** Remove a member (managers), or leave (yourself). The last member leaving ends the household. */
  .delete("/:id/members/:userId", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    const target = c.req.param("userId");
    const self = target === user.id;
    if (!self) await requireManager(id, user.id);
    const role = await membership(id, target);
    const others = (await householdMemberIds(id, target)).length;
    if (others === 0) await deleteHousehold(id);
    else {
      if (role === "manager" && (await managerCount(id)) <= 1) {
        throw new HTTPException(400, { message: "A household needs a manager. Make someone else a manager first." });
      }
      await removeMember(id, target);
    }
    return c.json({ households: await loadHouseholds(user.id) });
  });
