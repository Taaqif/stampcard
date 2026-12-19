import type { CardAccess } from "@stampcard/shared";
import { and, eq, gt, inArray, notInArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "../db";

const { cards, cardShares, cardHouseholds, householdMembers, accessRevocations } = schema;

/**
 * Who can see a card, and what they can do with it. One person's access is the strongest of:
 * - owning it;
 * - a share to them (contributor or viewer);
 * - being in a household the card is in (managers and contributors edit, viewers look).
 */

/** Cards this user can see. */
export function visibleTo(userId: string): SQL {
  return or(
    eq(cards.ownerId, userId),
    sql`exists (select 1 from ${cardShares} s where s.card_id = ${cards.id} and s.user_id = ${userId})`,
    sql`exists (select 1 from ${cardHouseholds} ch join ${householdMembers} hm on hm.household_id = ch.household_id
      where ch.card_id = ${cards.id} and hm.user_id = ${userId})`,
  )!;
}

/** This user's access to the card in the current row (owner / contributor / viewer). */
export function accessOf(userId: string) {
  return sql<CardAccess>`case
    when ${cards.ownerId} = ${userId} then 'owner'
    when exists (select 1 from ${cardShares} s where s.card_id = ${cards.id} and s.user_id = ${userId} and s.role = 'contributor')
      or exists (select 1 from ${cardHouseholds} ch join ${householdMembers} hm on hm.household_id = ch.household_id
        where ch.card_id = ${cards.id} and hm.user_id = ${userId} and hm.role in ('manager', 'contributor'))
      then 'contributor'
    else 'viewer' end`;
}

/** The households the card is in that this user can see: all of them for its owner, the shared ones otherwise. */
export function householdsOf(userId: string) {
  return sql<{ id: string; name: string }[]>`coalesce((
    select json_agg(json_build_object('id', h.id, 'name', h.name) order by lower(h.name))
    from ${cardHouseholds} ch join households h on h.id = ch.household_id
    where ch.card_id = ${cards.id}
      and (${cards.ownerId} = ${userId}
        or exists (select 1 from ${householdMembers} hm where hm.household_id = ch.household_id and hm.user_id = ${userId}))
  ), '[]'::json)`;
}

export const canEdit = (access: CardAccess) => access === "owner" || access === "contributor";

/**
 * People may have lost sight of these cards (they left a household, a share ended…): note it, so their next sync
 * drops the cards from their devices. Checked again at sync time, so noting someone who can still see a card (another
 * household, their own card) does no harm.
 */
export async function noteRevoked(pairs: { userId: string; cardId: string }[]) {
  if (!pairs.length) return;
  const now = new Date();
  await db
    .insert(accessRevocations)
    .values(pairs.map((p) => ({ ...p, at: now })))
    .onConflictDoUpdate({ target: [accessRevocations.userId, accessRevocations.cardId], set: { at: now } });
}

/** Cards in a household (for revoking or announcing them when membership changes). */
export async function householdCardIds(householdId: string) {
  const rows = await db.select({ id: cardHouseholds.cardId }).from(cardHouseholds).where(eq(cardHouseholds.householdId, householdId));
  return rows.map((r) => r.id);
}

/** Members of a household, other than `except`. */
export async function householdMemberIds(householdId: string, except?: string) {
  const rows = await db
    .select({ id: householdMembers.userId })
    .from(householdMembers)
    .where(except ? and(eq(householdMembers.householdId, householdId), notInArray(householdMembers.userId, [except])) : eq(householdMembers.householdId, householdId));
  return rows.map((r) => r.id);
}

/**
 * Cards someone newly has access to: bump them so the next incremental sync (by server time) sends them, even
 * though the cards themselves didn't change.
 */
export async function announce(cardIds: string[]) {
  if (!cardIds.length) return;
  await db.update(cards).set({ modifiedAt: new Date() }).where(inArray(cards.id, cardIds));
}

/** Revocations for this user since a time, for cards they can't see any more (sent as deletions). */
export async function revokedSince(userId: string, since: Date) {
  const rows = await db
    .select({ id: accessRevocations.cardId })
    .from(accessRevocations)
    .innerJoin(cards, eq(cards.id, accessRevocations.cardId))
    .where(and(eq(accessRevocations.userId, userId), gt(accessRevocations.at, since), sql`not (${visibleTo(userId)})`));
  return rows.map((r) => r.id);
}
