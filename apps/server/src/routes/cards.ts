import { cardInput, cardPatch, LOGO_SHAPES, syncRequest, TEXT_COLORS, type Card, type SyncResponse, type TextColor } from "@stampcard/shared";
import { and, eq, gt, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requireAuth, type AppEnv, type UserRow } from "../auth/session";
import { db, schema } from "../db";
import { sniffImage } from "../lib/image";
import { accessOf, canEdit, householdsOf, revokedSince, visibleTo } from "../lib/access";

const { cards, users, cardFavorites, cardArchives, cardCategories, cardShares, cardLinks } = schema;

const cardSelect = (userId: string) => ({
  card: {
    id: cards.id,
    ownerId: cards.ownerId,
    name: cards.name,
    number: cards.number,
    barcodeFormat: cards.barcodeFormat,
    color: cards.color,
    notes: cards.notes,
    website: cards.website,
    expiresOn: cards.expiresOn,
    fields: cards.fields,
    logoShape: cards.logoShape,
    logoColors: cards.logoColors,
    textColor: cards.textColor,
    hasLogo: sql<boolean>`${cards.logo} is not null`,
    lastUsedAt: cards.lastUsedAt,
    createdAt: cards.createdAt,
    updatedAt: cards.updatedAt,
    deletedAt: cards.deletedAt,
  },
  ownerName: users.name,
  favorite: sql<boolean>`exists (select 1 from ${cardFavorites} f where f.card_id = ${cards.id} and f.user_id = ${userId})`,
  archived: sql<boolean>`exists (select 1 from ${cardArchives} a where a.card_id = ${cards.id} and a.user_id = ${userId})`,
  category: sql<string | null>`(select k.category from ${cardCategories} k where k.card_id = ${cards.id} and k.user_id = ${userId})`,
  access: accessOf(userId),
  households: householdsOf(userId),
  peopleCount: sql<number>`(select count(*) from ${cardShares} s where s.card_id = ${cards.id})::int`,
  linkCount: sql<number>`(select count(*) from ${cardLinks} l where l.card_id = ${cards.id} and l.expires_at > now())::int`,
});

type Row = Awaited<ReturnType<typeof queryCards>>[number];

function queryCards(user: UserRow, where?: SQL) {
  return db
    .select(cardSelect(user.id))
    .from(cards)
    .innerJoin(users, eq(users.id, cards.ownerId))
    .where(and(visibleTo(user.id), where));
}

function toCard(r: Row, userId: string): Card {
  return {
    id: r.card.id,
    ownerId: r.card.ownerId,
    ownerName: r.ownerName,
    isOwner: r.card.ownerId === userId,
    name: r.card.name,
    number: r.card.number,
    barcodeFormat: r.card.barcodeFormat as Card["barcodeFormat"],
    color: r.card.color,
    notes: r.card.notes,
    website: r.card.website,
    expiresOn: r.card.expiresOn,
    fields: r.card.fields,
    logoShape: (LOGO_SHAPES as readonly string[]).includes(r.card.logoShape) ? (r.card.logoShape as Card["logoShape"]) : "auto",
    logoColors: r.card.logoColors,
    textColor: (TEXT_COLORS as readonly string[]).includes(r.card.textColor) ? (r.card.textColor as TextColor) : "auto",
    favorite: r.favorite,
    archived: r.archived,
    category: r.category ?? null,
    // Older apps read this: shared into any household.
    sharedWithHousehold: r.households.length > 0,
    access: r.access,
    households: r.households,
    ...(r.card.ownerId === userId ? { peopleCount: r.peopleCount, linkCount: r.linkCount } : {}),
    hasLogo: r.card.hasLogo,
    lastUsedAt: r.card.lastUsedAt?.toISOString() ?? null,
    createdAt: r.card.createdAt.toISOString(),
    updatedAt: r.card.updatedAt.toISOString(),
  };
}

export async function getVisible(user: UserRow, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HTTPException(404, { message: "Card not found" });
  const [row] = await queryCards(user, and(eq(cards.id, id), isNull(cards.deletedAt)));
  if (!row) throw new HTTPException(404, { message: "Card not found" });
  return row;
}

export async function getOwned(user: UserRow, id: string) {
  const row = await getVisible(user, id);
  if (row.card.ownerId !== user.id) throw new HTTPException(403, { message: "Only the card's owner can do that" });
  return row;
}

/** Owner or contributor: may change the card's details and logo. */
async function getEditable(user: UserRow, id: string) {
  const row = await getVisible(user, id);
  if (!canEdit(row.access)) throw new HTTPException(403, { message: "You can view this card but not change it" });
  return row;
}

async function setArchived(userId: string, cardId: string, archived: boolean) {
  if (archived) await db.insert(cardArchives).values({ userId, cardId }).onConflictDoNothing();
  else await db.delete(cardArchives).where(and(eq(cardArchives.userId, userId), eq(cardArchives.cardId, cardId)));
}

/** This user's category for a card (null or empty: none). */
async function setCategory(userId: string, cardId: string, category: string | null) {
  const name = category?.trim().replace(/\s+/g, " ").slice(0, 40) || null;
  if (!name) await db.delete(cardCategories).where(and(eq(cardCategories.userId, userId), eq(cardCategories.cardId, cardId)));
  else
    await db
      .insert(cardCategories)
      .values({ userId, cardId, category: name })
      .onConflictDoUpdate({ target: [cardCategories.userId, cardCategories.cardId], set: { category: name } });
}

async function setFavorite(userId: string, cardId: string, favorite: boolean) {
  if (favorite) await db.insert(cardFavorites).values({ userId, cardId }).onConflictDoNothing();
  else await db.delete(cardFavorites).where(and(eq(cardFavorites.userId, userId), eq(cardFavorites.cardId, cardId)));
}

export const MAX_LOGO_BYTES = 1024 * 1024;

/** Timestamps for a write. `updatedAt` may come from a device; `modifiedAt` is always server time. */
const touch = (updatedAt?: Date) => {
  const now = new Date();
  return { updatedAt: updatedAt ?? now, modifiedAt: now };
};

const createInput = cardInput.extend({ id: z.string().uuid().optional() });

export const cardRoutes = new Hono<AppEnv>()
  .use(requireAuth)

  /**
   * List cards. With `?since=<ISO>` returns changes (including deletions) after that time,
   * for incremental sync from mobile clients.
   */
  .get("/", async (c) => {
    const user = c.get("user");
    const since = c.req.query("since");
    const serverTime = new Date().toISOString();
    if (since) {
      const sinceDate = new Date(since);
      if (Number.isNaN(sinceDate.getTime())) throw new HTTPException(400, { message: "Invalid since" });
      const rows = await queryCards(user, gt(cards.modifiedAt, sinceDate));
      return c.json({
        serverTime,
        cards: rows.filter((r) => !r.card.deletedAt).map((r) => toCard(r, user.id)),
        deleted: [...rows.filter((r) => r.card.deletedAt).map((r) => r.card.id), ...(await revokedSince(user.id, sinceDate))],
      });
    }
    const rows = await queryCards(user, isNull(cards.deletedAt)).orderBy(sql`lower(${cards.name})`);
    return c.json({ serverTime, cards: rows.map((r) => toCard(r, user.id)), deleted: [] as string[] });
  })

  .post("/", async (c) => {
    const user = c.get("user");
    // Devices may supply the id (UUID) so cards created offline keep their identity.
    const input = createInput.parse(await c.req.json());
    const { favorite, archived, category, id, sharedWithHousehold: _s, ...values } = input;
    if (id) {
      const [exists] = await db.select({ id: cards.id }).from(cards).where(eq(cards.id, id));
      if (exists) throw new HTTPException(409, { message: "A card with this id already exists" });
    }
    const [created] = await db
      .insert(cards)
      .values({ ...values, ...(id ? { id } : {}), ownerId: user.id })
      .returning({ id: cards.id });
    if (favorite) await setFavorite(user.id, created!.id, true);
    if (archived) await setArchived(user.id, created!.id, true);
    if (category) await setCategory(user.id, created!.id, category);
    return c.json({ card: toCard(await getVisible(user, created!.id), user.id) }, 201);
  })

  /**
   * Batch sync for local-first devices: apply the device's changes (last write wins per card,
   * tombstones stay deleted), then return everything modified since `since`.
   */
  .post("/sync", async (c) => {
    const user = c.get("user");
    const req = syncRequest.parse(await c.req.json());
    const rejected: SyncResponse["rejected"] = [];
    const now = Date.now();

    for (const change of req.changes) {
      // Never let a device clock in the future pin a card forever.
      const changedAt = new Date(Math.min(new Date(change.updatedAt).getTime(), now));
      const { id, deleted, favorite, archived, category, updatedAt: _u, ...fields } = change;
      const [existing] = await db
        .select({ id: cards.id, ownerId: cards.ownerId, updatedAt: cards.updatedAt, deletedAt: cards.deletedAt })
        .from(cards)
        .where(eq(cards.id, id));

      if (!existing) {
        if (deleted) continue; // created and deleted offline: nothing to do
        const full = cardInput.safeParse({ ...fields, favorite, archived, category });
        if (!full.success) {
          rejected.push({ id, reason: "invalid" });
          continue;
        }
        const { favorite: fav, archived: arch, category: cat, sharedWithHousehold: _s, ...values } = full.data;
        await db.insert(cards).values({ ...values, id, ownerId: user.id, createdAt: changedAt, ...touch(changedAt) });
        if (fav) await setFavorite(user.id, id, true);
        if (arch) await setArchived(user.id, id, true);
        if (cat) await setCategory(user.id, id, cat);
        continue;
      }

      const visible = (await queryCards(user, eq(cards.id, id))).length > 0;
      if (!visible) {
        rejected.push({ id, reason: "forbidden" });
        continue;
      }
      if ((favorite !== undefined || archived !== undefined || category !== undefined) && !existing.deletedAt) {
        if (favorite !== undefined) await setFavorite(user.id, id, favorite);
        if (archived !== undefined) await setArchived(user.id, id, archived);
        if (category !== undefined) await setCategory(user.id, id, category);
        await db.update(cards).set({ modifiedAt: new Date() }).where(eq(cards.id, id));
      }
      const hasFieldChanges = deleted || Object.keys(fields).length > 0;
      if (!hasFieldChanges) continue;
      // Deleting is the owner's; changing it, the owner's and contributors'.
      const [mine] = await queryCards(user, eq(cards.id, id));
      if (deleted ? existing.ownerId !== user.id : !mine || !canEdit(mine.access)) {
        rejected.push({ id, reason: "forbidden" });
        continue;
      }
      if (existing.deletedAt || changedAt <= existing.updatedAt) {
        rejected.push({ id, reason: "stale" });
        continue;
      }
      if (deleted) {
        await db
          .update(cards)
          .set({ deletedAt: changedAt, logo: null, logoMime: null, ...touch(changedAt) })
          .where(eq(cards.id, id));
      } else {
        const patch = cardPatch.safeParse(fields);
        if (!patch.success) {
          rejected.push({ id, reason: "invalid" });
          continue;
        }
        const { favorite: _f, archived: _a, category: _k, sharedWithHousehold: _s, ...values } = patch.data;
        await db.update(cards).set({ ...values, ...touch(changedAt) }).where(eq(cards.id, id));
      }
    }

    const serverTime = new Date().toISOString();
    const rows = await queryCards(user, req.since ? gt(cards.modifiedAt, new Date(req.since)) : undefined);
    // Cards this person can't see any more (left a household, a share ended): gone from their devices too.
    const revoked = req.since ? await revokedSince(user.id, new Date(req.since)) : [];
    return c.json<SyncResponse>({
      serverTime,
      cards: rows.filter((r) => !r.card.deletedAt).map((r) => toCard(r, user.id)),
      deleted: [...rows.filter((r) => r.card.deletedAt).map((r) => r.card.id), ...revoked],
      rejected,
    });
  })

  .get("/:id", async (c) => {
    const user = c.get("user");
    return c.json({ card: toCard(await getVisible(user, c.req.param("id")), user.id) });
  })

  .patch("/:id", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    const patch = cardPatch.parse(await c.req.json());
    // The household switch is gone (cards are added to households from Sharing): ignored from older clients.
    const { favorite, archived, category, sharedWithHousehold: _s, ...values } = patch;
    const row = await getVisible(user, id);
    if (Object.keys(values).length > 0) {
      if (!canEdit(row.access)) throw new HTTPException(403, { message: "You can view this card but not change it" });
      await db
        .update(cards)
        .set({ ...values, ...touch() })
        .where(eq(cards.id, id));
    }
    if (favorite !== undefined || archived !== undefined || category !== undefined) {
      if (favorite !== undefined) await setFavorite(user.id, id, favorite);
      if (archived !== undefined) await setArchived(user.id, id, archived);
      if (category !== undefined) await setCategory(user.id, id, category);
      await db.update(cards).set({ modifiedAt: new Date() }).where(eq(cards.id, id));
    }
    return c.json({ card: toCard(await getVisible(user, id), user.id) });
  })

  .delete("/:id", async (c) => {
    const user = c.get("user");
    const row = await getOwned(user, c.req.param("id"));
    await db
      .update(cards)
      .set({ deletedAt: new Date(), ...touch(), logo: null, logoMime: null })
      .where(eq(cards.id, row.card.id));
    return c.json({ ok: true });
  })

  /** Mark as used (sorting by recent use, like at the checkout). */
  .post("/:id/used", async (c) => {
    const user = c.get("user");
    const row = await getVisible(user, c.req.param("id"));
    await db.update(cards).set({ lastUsedAt: new Date() }).where(eq(cards.id, row.card.id));
    return c.json({ ok: true });
  })

  .get("/:id/logo", async (c) => {
    const user = c.get("user");
    const row = await getVisible(user, c.req.param("id"));
    const [img] = await db
      .select({ logo: cards.logo, mime: cards.logoMime })
      .from(cards)
      .where(eq(cards.id, row.card.id));
    if (!img?.logo) throw new HTTPException(404, { message: "No logo" });
    return c.body(new Uint8Array(img.logo), 200, {
      "content-type": img.mime ?? "application/octet-stream",
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    });
  })

  .put("/:id/logo", async (c) => {
    const user = c.get("user");
    const row = await getEditable(user, c.req.param("id"));
    const buf = Buffer.from(await c.req.arrayBuffer());
    if (buf.length === 0) throw new HTTPException(400, { message: "Empty image" });
    if (buf.length > MAX_LOGO_BYTES) throw new HTTPException(413, { message: "Logo must be under 1 MB" });
    const mime = sniffImage(buf);
    if (!mime) throw new HTTPException(415, { message: "Logo must be PNG, JPEG, WebP or GIF" });
    await db.update(cards).set({ logo: buf, logoMime: mime, ...touch() }).where(eq(cards.id, row.card.id));
    return c.json({ card: toCard(await getVisible(user, row.card.id), user.id) });
  })

  .delete("/:id/logo", async (c) => {
    const user = c.get("user");
    const row = await getEditable(user, c.req.param("id"));
    await db.update(cards).set({ logo: null, logoMime: null, ...touch() }).where(eq(cards.id, row.card.id));
    return c.json({ card: toCard(await getVisible(user, row.card.id), user.id) });
  });
