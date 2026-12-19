import type { HouseholdRole, IncomingInvite } from "@stampcard/shared";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { randomToken, sha256 } from "../auth/session";
import { db, schema } from "../db";
import { env } from "../env";
import { announce, householdCardIds } from "./access";

const { invites, householdMembers, cardShares, cards, households, users } = schema;

/** How long an invitation stays open. */
export const INVITE_DAYS = 14;
/** At most this many invitations from one person a day (spam guard, mostly for a public instance). */
const DAILY_INVITES = 50;

type InviteRow = typeof invites.$inferSelect;

/**
 * Invite an email address to a household or a card. Never says whether the address has an account: the invitation
 * waits for whoever signs in with it, and the link (returned once, its token stored hashed) works for anyone.
 */
export async function createInvite(opts: {
  kind: "household" | "card";
  targetId: string;
  email: string;
  role: HouseholdRole;
  invitedBy: string;
}) {
  const since = new Date(Date.now() - 24 * 3600_000);
  const [sent] = await db
    .select({ n: count() })
    .from(invites)
    .where(and(eq(invites.invitedBy, opts.invitedBy), gt(invites.createdAt, since)));
  if ((sent?.n ?? 0) >= DAILY_INVITES) throw new HTTPException(429, { message: "That's a lot of invitations for one day. Try again tomorrow." });
  // One open invitation per address and target: inviting again replaces it (a new link, the new role).
  await db
    .delete(invites)
    .where(
      and(
        sql`lower(${invites.email}) = ${opts.email.toLowerCase()}`,
        opts.kind === "household" ? eq(invites.householdId, opts.targetId) : eq(invites.cardId, opts.targetId),
      ),
    );
  const token = randomToken();
  const [row] = await db
    .insert(invites)
    .values({
      kind: opts.kind,
      householdId: opts.kind === "household" ? opts.targetId : null,
      cardId: opts.kind === "card" ? opts.targetId : null,
      email: opts.email.toLowerCase(),
      role: opts.role,
      invitedBy: opts.invitedBy,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 3600_000),
    })
    .returning();
  return { invite: row!, url: `${env.PUBLIC_URL.replace(/\/$/, "")}/invite/${token}` };
}

const RANK: Record<HouseholdRole, number> = { viewer: 0, contributor: 1, manager: 2 };

/** Accept: join the household or get the card, then the invitation is used up. */
export async function acceptInvite(inv: InviteRow, userId: string) {
  if (inv.expiresAt < new Date()) {
    await db.delete(invites).where(eq(invites.id, inv.id));
    throw new HTTPException(410, { message: "This invitation has expired. Ask for a new one." });
  }
  if (inv.kind === "household" && inv.householdId) {
    const [had] = await db
      .select({ role: householdMembers.role })
      .from(householdMembers)
      .where(and(eq(householdMembers.householdId, inv.householdId), eq(householdMembers.userId, userId)));
    // Already in it: keep the stronger role.
    if (!had || RANK[inv.role] > RANK[had.role]) {
      await db
        .insert(householdMembers)
        .values({ householdId: inv.householdId, userId, role: inv.role })
        .onConflictDoUpdate({ target: [householdMembers.householdId, householdMembers.userId], set: { role: inv.role } });
    }
    await announce(await householdCardIds(inv.householdId));
  } else if (inv.kind === "card" && inv.cardId) {
    const [card] = await db.select({ ownerId: cards.ownerId, deletedAt: cards.deletedAt }).from(cards).where(eq(cards.id, inv.cardId));
    if (!card || card.deletedAt) {
      await db.delete(invites).where(eq(invites.id, inv.id));
      throw new HTTPException(410, { message: "This card isn't there any more." });
    }
    if (card.ownerId !== userId) {
      const role = inv.role === "viewer" ? "viewer" : "contributor";
      await db
        .insert(cardShares)
        .values({ cardId: inv.cardId, userId, role })
        .onConflictDoUpdate({ target: [cardShares.cardId, cardShares.userId], set: { role } });
      await announce([inv.cardId]);
    }
  }
  await db.delete(invites).where(eq(invites.id, inv.id));
}

/** What an invitation is for, as the invited person sees it. */
export async function describeInvites(rows: InviteRow[]): Promise<IncomingInvite[]> {
  const out: IncomingInvite[] = [];
  for (const inv of rows) {
    const [by] = await db.select({ name: users.name }).from(users).where(eq(users.id, inv.invitedBy));
    if (inv.kind === "household" && inv.householdId) {
      const [h] = await db.select({ name: households.name }).from(households).where(eq(households.id, inv.householdId));
      if (!h) continue;
      out.push({ id: inv.id, kind: "household", name: h.name, role: inv.role, invitedBy: by?.name ?? "Someone", expiresAt: inv.expiresAt.toISOString() });
    } else if (inv.kind === "card" && inv.cardId) {
      const [c] = await db.select({ name: cards.name, color: cards.color, deletedAt: cards.deletedAt }).from(cards).where(eq(cards.id, inv.cardId));
      if (!c || c.deletedAt) continue;
      out.push({ id: inv.id, kind: "card", name: c.name, color: c.color, role: inv.role, invitedBy: by?.name ?? "Someone", expiresAt: inv.expiresAt.toISOString() });
    }
  }
  return out;
}

/** An open invitation from its link's token. */
export async function inviteByToken(token: string) {
  const [inv] = await db.select().from(invites).where(eq(invites.tokenHash, sha256(token)));
  if (!inv || inv.expiresAt < new Date()) throw new HTTPException(404, { message: "This invitation link isn't valid any more." });
  return inv;
}

/** Waiting invitations, as their sender sees them. */
export async function pendingInvites(where: { householdId: string } | { cardId: string }) {
  const rows = await db
    .select({ id: invites.id, email: invites.email, role: invites.role, expiresAt: invites.expiresAt, invitedBy: users.name })
    .from(invites)
    .innerJoin(users, eq(users.id, invites.invitedBy))
    .where(
      and(
        "householdId" in where ? eq(invites.householdId, where.householdId) : eq(invites.cardId, where.cardId),
        gt(invites.expiresAt, new Date()),
      ),
    )
    .orderBy(invites.createdAt);
  return rows.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString() }));
}
