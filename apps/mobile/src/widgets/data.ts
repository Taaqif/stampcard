import { stampPaths } from "@stampcard/shared";
import { File } from "expo-file-system";
import { getCards, type LocalCard } from "@/lib/cards";
import { db, migrate } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { sortCards } from "@/lib/sort";

/** Widgets read the same SQLite database as the app — works with the app closed and no connection. */

export function widgetCard(widgetId: number): LocalCard | null {
  migrate();
  const row = db.getFirstSync<{ card_id: string }>("SELECT card_id FROM widget_cards WHERE widget_id = ?", [widgetId]);
  const cards = getCards();
  return (row && cards.find((c) => c.id === row.card_id)) || null;
}

export function setWidgetCard(widgetId: number, cardId: string) {
  migrate();
  db.runSync(
    "INSERT INTO widget_cards (widget_id, card_id) VALUES (?, ?) ON CONFLICT(widget_id) DO UPDATE SET card_id = excluded.card_id",
    [widgetId, cardId],
  );
}

export function forgetWidget(widgetId: number) {
  migrate();
  db.runSync("DELETE FROM widget_cards WHERE widget_id = ?", [widgetId]);
}

/** Favourites first (in the wallet's order), then the rest, for the list widget. */
export function widgetCards(): { cards: LocalCard[]; favourites: boolean } {
  const all = [...getCards()].sort(sortCards(getSettings().sort));
  const favs = all.filter((c) => c.favorite);
  return favs.length ? { cards: favs, favourites: true } : { cards: all, favourites: false };
}

/** Logo as a data: URI (widgets can't read app files directly). Skips very large images. */
export function logoDataUri(card: LocalCard): `data:image${string}` | null {
  if (!card.logoUri) return null;
  try {
    const f = new File(card.logoUri);
    if (!f.exists || f.size > 400_000) return null;
    const ext = /\.(\w+)$/.exec(card.logoUri)?.[1]?.toLowerCase();
    const mime = ext === "jpg" || ext === "jpeg" ? "jpeg" : ext === "webp" ? "webp" : ext === "gif" ? "gif" : "png";
    return `data:image/${mime};base64,${f.base64Sync()}`;
  } catch {
    return null;
  }
}

const STAMP = stampPaths();
/** The brand mark as an SVG string (widget header). */
export function stampSvg(color: string, star = "#F27655") {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 72 72"><g transform="rotate(${STAMP.tilt} 32 32)"><path d="${STAMP.outer}${STAMP.window}" fill="${color}" fill-rule="evenodd"/><polygon points="${STAMP.star}" fill="${star}" stroke="${star}" stroke-width="${STAMP.starRound}" stroke-linejoin="round"/></g></svg>`;
}
