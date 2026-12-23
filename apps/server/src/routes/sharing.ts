import { cardLinkInput, shareInviteInput, shareRoleInput, type CardSharing, type PublicCard } from "@stampcard/shared";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { randomToken, requireAuth, sha256, type AppEnv } from "../auth/session";
import { seal, unseal } from "../lib/crypto";
import { db, schema } from "../db";
import { env } from "../env";
import { announce, householdMemberIds, noteRevoked } from "../lib/access";
import { createInvite, pendingInvites } from "../lib/invites";
import { rateLimit } from "../lib/rate-limit";
import { getOwned } from "./cards";

const { cards, cardHouseholds, cardShares, cardLinks, householdMembers, households, users, invites } = schema;

/** Public links: at most this far ahead, and this many open at once per card. */
const MAX_LINK_DAYS = 90;
const MAX_LINKS = 20;

const linkUrl = (token: string) => `${env.PUBLIC_URL.replace(/\/$/, "")}/s/${token}`;
const linkUrlOf = (stored: string) => {
  const token = unseal(stored);
  return token ? linkUrl(token) : null;
};

async function sharingOf(cardId: string, ownerId: string): Promise<CardSharing> {
  const [hs, people, links, invited] = await Promise.all([
    db
      .select({
        id: households.id,
        name: households.name,
        shared: sql<boolean>`exists (select 1 from ${cardHouseholds} ch where ch.card_id = ${cardId} and ch.household_id = ${households.id})`,
        memberCount: sql<number>`(select count(*) from ${householdMembers} m where m.household_id = ${households.id})::int`,
      })
      .from(householdMembers)
      .innerJoin(households, eq(households.id, householdMembers.householdId))
      .where(eq(householdMembers.userId, ownerId))
      .orderBy(sql`lower(${households.name})`),
    db
      .select({ id: users.id, name: users.name, email: users.email, role: cardShares.role })
      .from(cardShares)
      .innerJoin(users, eq(users.id, cardShares.userId))
      .where(eq(cardShares.cardId, cardId))
      .orderBy(sql`lower(${users.name})`),
    db
      .select()
      .from(cardLinks)
      .where(and(eq(cardLinks.cardId, cardId), gt(cardLinks.expiresAt, new Date())))
      .orderBy(cardLinks.createdAt),
    pendingInvites({ cardId }),
  ]);
  return {
    households: hs,
    people,
    invites: invited,
    links: links.map((l) => ({
      id: l.id,
      createdAt: l.createdAt.toISOString(),
      expiresAt: l.expiresAt.toISOString(),
      includeDetails: l.includeDetails,
      views: l.views,
      lastViewedAt: l.lastViewedAt?.toISOString() ?? null,
      url: l.token ? linkUrlOf(l.token) : null,
    })),
    linksEnabled: env.PUBLIC_LINKS_ENABLED,
    demo: env.DEMO_MODE,
  };
}

/** Who a card is shared with, and its public links. Only its owner decides who sees a card. */
export const sharingRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  .get("/:id/sharing", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    return c.json({ sharing: await sharingOf(row.card.id, user.id) });
  })

  /** Into one of the owner's households: every member sees it. */
  .put("/:id/households/:householdId", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    const householdId = c.req.param("householdId");
    const [m] = await db
      .select({ role: householdMembers.role })
      .from(householdMembers)
      .where(and(eq(householdMembers.householdId, householdId), eq(householdMembers.userId, user.id)));
    if (!m) throw new HTTPException(404, { message: "Household not found" });
    await db.insert(cardHouseholds).values({ cardId: row.card.id, householdId }).onConflictDoNothing();
    await announce([row.card.id]);
    return c.json({ sharing: await sharingOf(row.card.id, user.id) });
  })

  .delete("/:id/households/:householdId", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    const householdId = c.req.param("householdId");
    await db.delete(cardHouseholds).where(and(eq(cardHouseholds.cardId, row.card.id), eq(cardHouseholds.householdId, householdId)));
    const members = await householdMemberIds(householdId, user.id);
    await noteRevoked(members.map((userId) => ({ userId, cardId: row.card.id })));
    await announce([row.card.id]);
    return c.json({ sharing: await sharingOf(row.card.id, user.id) });
  })

  /** Share with one person by email: they get an invitation. The link is only in this answer. */
  .post("/:id/invites", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    const { email, role } = shareInviteInput.parse(await c.req.json());
    if (email === user.email.toLowerCase()) throw new HTTPException(400, { message: "That's your own address" });
    const { invite, url } = await createInvite({ kind: "card", targetId: row.card.id, email, role, invitedBy: user.id });
    return c.json({ sharing: await sharingOf(row.card.id, user.id), id: invite.id, url }, 201);
  })

  .delete("/:id/invites/:inviteId", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    await db.delete(invites).where(and(eq(invites.id, c.req.param("inviteId")), eq(invites.cardId, row.card.id)));
    return c.json({ sharing: await sharingOf(row.card.id, user.id) });
  })

  .patch("/:id/people/:userId", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    const { role } = shareRoleInput.parse(await c.req.json());
    await db
      .update(cardShares)
      .set({ role })
      .where(and(eq(cardShares.cardId, row.card.id), eq(cardShares.userId, c.req.param("userId"))));
    await announce([row.card.id]);
    return c.json({ sharing: await sharingOf(row.card.id, user.id) });
  })

  .delete("/:id/people/:userId", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    const target = c.req.param("userId");
    await db.delete(cardShares).where(and(eq(cardShares.cardId, row.card.id), eq(cardShares.userId, target)));
    await noteRevoked([{ userId: target, cardId: row.card.id }]);
    return c.json({ sharing: await sharingOf(row.card.id, user.id) });
  })

  /** A timed public link. The link itself is only in this answer: it's stored hashed. */
  .post("/:id/links", async (c) => {
    const user = c.get("user");
    if (!env.PUBLIC_LINKS_ENABLED) throw new HTTPException(403, { message: "Public links are turned off on this server" });
    const row = await getOwned(user, c.req.param("id"));
    const { expiresAt, includeDetails } = cardLinkInput.parse(await c.req.json());
    const until = new Date(expiresAt);
    if (until.getTime() <= Date.now() + 60_000) throw new HTTPException(400, { message: "Pick a time in the future" });
    if (until.getTime() > Date.now() + MAX_LINK_DAYS * 24 * 3600_000) {
      throw new HTTPException(400, { message: `A link can last up to ${MAX_LINK_DAYS} days` });
    }
    const [open] = await db
      .select({ n: count() })
      .from(cardLinks)
      .where(and(eq(cardLinks.cardId, row.card.id), gt(cardLinks.expiresAt, new Date())));
    if ((open?.n ?? 0) >= MAX_LINKS) throw new HTTPException(400, { message: "This card has a lot of open links. Revoke some first." });
    const token = randomToken();
    const [link] = await db
      .insert(cardLinks)
      .values({ cardId: row.card.id, tokenHash: sha256(token), token: seal(token), createdBy: user.id, includeDetails, expiresAt: until })
      .returning({ id: cardLinks.id });
    return c.json(
      { sharing: await sharingOf(row.card.id, user.id), id: link!.id, url: linkUrl(token) },
      201,
    );
  })

  .delete("/:id/links/:linkId", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    await db.delete(cardLinks).where(and(eq(cardLinks.id, c.req.param("linkId")), eq(cardLinks.cardId, row.card.id)));
    return c.json({ sharing: await sharingOf(row.card.id, user.id) });
  });

/**
 * A public link, opened by anyone: the card as it is now, read-only, with nothing about its owner. Not cached,
 * not indexed, no referrer. Rate-limited against guessing.
 */
export const publicRoutes = new Hono().get("/links/:token", rateLimit({ windowMs: 60_000, max: 60 }), async (c) => {
  c.header("Cache-Control", "no-store");
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header("Referrer-Policy", "no-referrer");
  const gone = () => c.json({ error: "This link has expired or was turned off." }, 404);
  if (!env.PUBLIC_LINKS_ENABLED) return gone();
  const [link] = await db.select().from(cardLinks).where(eq(cardLinks.tokenHash, sha256(c.req.param("token"))));
  if (!link || link.expiresAt < new Date()) return gone();
  const [card] = await db.select().from(cards).where(eq(cards.id, link.cardId));
  if (!card || card.deletedAt) return gone();
  await db
    .update(cardLinks)
    .set({ views: sql`${cardLinks.views} + 1`, lastViewedAt: new Date() })
    .where(eq(cardLinks.id, link.id));
  const body: PublicCard = {
    name: card.name,
    number: card.number,
    barcodeFormat: card.barcodeFormat as PublicCard["barcodeFormat"],
    color: card.color,
    textColor: (["auto", "light", "dark"].includes(card.textColor) ? card.textColor : "auto") as PublicCard["textColor"],
    logoShape: (["auto", "circle", "rounded", "rect"].includes(card.logoShape) ? card.logoShape : "auto") as PublicCard["logoShape"],
    logo: card.logo ? `data:${card.logoMime ?? "image/png"};base64,${card.logo.toString("base64")}` : null,
    // Never secret details (PINs…); the rest only if the owner chose to include them.
    fields: link.includeDetails ? card.fields.filter((f) => !f.secret) : [],
    notes: link.includeDetails ? card.notes : "",
    expiresOn: card.expiresOn,
    linkExpiresAt: link.expiresAt.toISOString(),
  };
  return c.json({ card: body });
});
