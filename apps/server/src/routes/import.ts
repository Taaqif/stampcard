import type { ImportResult } from "@stampcard/shared";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requireAuth, type AppEnv } from "../auth/session";
import { db, schema } from "../db";
import { CatimaImportError, parseCatimaExport } from "../lib/catima";

export const importRoutes = new Hono<AppEnv>().use(requireAuth).post("/catima", async (c) => {
  const user = c.get("user");
  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) throw new HTTPException(400, { message: "Upload a Catima export file" });

  let parsed;
  try {
    parsed = parseCatimaExport(new Uint8Array(await file.arrayBuffer()));
  } catch (err) {
    if (err instanceof CatimaImportError) throw new HTTPException(400, { message: err.message });
    throw err;
  }

  const result: ImportResult = { imported: 0, skipped: 0, errors: [] };
  const existing = await db
    .select({ name: schema.cards.name, number: schema.cards.number })
    .from(schema.cards)
    .where(and(eq(schema.cards.ownerId, user.id), isNull(schema.cards.deletedAt)));
  const seen = new Set(existing.map((e) => `${e.name.toLowerCase()}\u0000${e.number}`));

  await db.transaction(async (tx) => {
    for (const card of parsed) {
      const key = `${card.name.toLowerCase()}\u0000${card.number}`;
      if (!card.number) {
        result.errors.push(`"${card.name}" has no card number`);
        continue;
      }
      if (seen.has(key)) {
        result.skipped++;
        continue;
      }
      seen.add(key);
      const [row] = await tx
        .insert(schema.cards)
        .values({
          ownerId: user.id,
          name: card.name.slice(0, 120),
          number: card.number.slice(0, 512),
          barcodeFormat: card.barcodeFormat,
          color: card.color,
          notes: card.notes.slice(0, 4000),
          expiresOn: card.expiresOn,
          fields: card.fields,
          logo: card.logo?.data ?? null,
          logoMime: card.logo?.mime ?? null,
        })
        .returning({ id: schema.cards.id });
      if (card.favorite) await tx.insert(schema.cardFavorites).values({ userId: user.id, cardId: row!.id });
      result.imported++;
    }
  });

  return c.json(result);
});
