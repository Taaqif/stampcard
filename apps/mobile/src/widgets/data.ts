import { stampPaths } from "@stampcard/shared";
import { File } from "expo-file-system";
import { getCards, type LocalCard } from "@/lib/cards";
import { db, kvGet, kvSet, migrate } from "@/lib/db";
import { getSettings, type WidgetPrefs } from "@/lib/settings";
import { walletOrder } from "@/lib/sort";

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
  setWidgetPrefs(widgetId, null);
}

/**
 * One Wallet widget's own look (long-press → Settings), or null when it follows the app's widget settings.
 * Stored whole, so later changes in the app don't reach a widget that was set up on its own.
 */
export function widgetOwnPrefs(widgetId: number): WidgetPrefs | null {
  const raw = kvGet(`widget:${widgetId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as WidgetPrefs;
  } catch {
    return null;
  }
}

export function setWidgetPrefs(widgetId: number, prefs: WidgetPrefs | null) {
  kvSet(`widget:${widgetId}`, prefs ? JSON.stringify(prefs) : null);
}

/** Favourites first (in the wallet's order), then the rest, for the list widget. */
export function widgetCards(): { cards: LocalCard[]; favourites: boolean } {
  // Same order as the app's card list: favourites first, then the rest, each in the user's sort.
  // Same order as the wallet: favourites first, then the user's sort (grouped by category when that's on).
  const cards = walletOrder(getCards().filter((c) => !c.archived));
  return { cards, favourites: cards.some((c) => c.favorite) };
}

/** A logo for the widgets: a data: URI (widgets can't read app files directly) and its width ÷ height. */
export type WidgetLogo = { uri: `data:image${string}`; ratio: number };

const logos = new Map<string, WidgetLogo | null>();

/** Small widget copies of the logos (logo-thumbs.ts makes them in the app): logo file → copy and width ÷ height. */
export type WidgetThumbs = Record<string, { uri: string; ratio: number }>;
export const WIDGET_THUMBS_KEY = "widget-thumbs";
export function readWidgetThumbs(): WidgetThumbs {
  try {
    return JSON.parse(kvGet(WIDGET_THUMBS_KEY) ?? "{}") as WidgetThumbs;
  } catch {
    return {};
  }
}
let thumbs: WidgetThumbs | null = null;
function thumbFor(logoUri: string) {
  // Read once per JS context, and again when a logo isn't in it (the app may have made it since).
  if (!thumbs || !(logoUri in thumbs)) thumbs = readWidgetThumbs();
  return thumbs[logoUri] ?? null;
}

/** Skips very large images. Cached per file (logo files are replaced, never rewritten, when a logo changes). */
export function widgetLogo(card: LocalCard): WidgetLogo | null {
  if (!card.logoUri) return null;
  if (logos.has(card.logoUri)) return logos.get(card.logoUri)!;
  let out: WidgetLogo | null = null;
  const thumb = thumbFor(card.logoUri);
  if (thumb) {
    try {
      const f = new File(thumb.uri);
      if (f.exists) out = { uri: `data:image/png;base64,${f.base64Sync()}`, ratio: thumb.ratio };
    } catch {
      out = null;
    }
    if (out) {
      logos.set(card.logoUri, out);
      return out;
    }
  }
  try {
    const f = new File(card.logoUri);
    if (f.exists && f.size <= 1_000_000) {
      const b64 = f.base64Sync();
      // The type from the bytes (older logos have no extension); SVG isn't drawable in a widget.
      const head = atob(b64.slice(0, 16));
      const mime = head.startsWith("\x89PNG") ? "png" : head.startsWith("\xff\xd8") ? "jpeg" : head.startsWith("GIF") ? "gif" : head.startsWith("RIFF") ? "webp" : null;
      if (!mime) throw new Error("not a bitmap");
      out = { uri: `data:image/${mime};base64,${b64}`, ratio: imageRatio(b64) };
    }
  } catch {
    out = null;
  }
  if (logos.size > 100) logos.clear();
  logos.set(card.logoUri, out);
  return out;
}

/** Width ÷ height from a PNG, GIF, JPEG or WebP header (1 if it can't be read). */
function imageRatio(b64: string): number {
  try {
    const bin = atob(b64.slice(0, 64_000 - (64_000 % 4)));
    const u8 = (i: number) => bin.charCodeAt(i);
    const be16 = (i: number) => (u8(i) << 8) | u8(i + 1);
    const le16 = (i: number) => u8(i) | (u8(i + 1) << 8);
    const be32 = (i: number) => ((u8(i) << 24) | (u8(i + 1) << 16) | (u8(i + 2) << 8) | u8(i + 3)) >>> 0;
    let w = 0;
    let h = 0;
    if (bin.startsWith("\x89PNG")) {
      w = be32(16);
      h = be32(20);
    } else if (bin.startsWith("GIF")) {
      w = le16(6);
      h = le16(8);
    } else if (bin.startsWith("RIFF") && bin.slice(8, 12) === "WEBP") {
      const kind = bin.slice(12, 16);
      if (kind === "VP8X") {
        w = 1 + (u8(24) | (u8(25) << 8) | (u8(26) << 16));
        h = 1 + (u8(27) | (u8(28) << 8) | (u8(29) << 16));
      } else if (kind === "VP8 ") {
        w = le16(26) & 0x3fff;
        h = le16(28) & 0x3fff;
      } else if (kind === "VP8L") {
        const b = u8(21) | (u8(22) << 8) | (u8(23) << 16) | (u8(24) << 24);
        w = 1 + (b & 0x3fff);
        h = 1 + ((b >> 14) & 0x3fff);
      }
    } else if (u8(0) === 0xff && u8(1) === 0xd8) {
      // JPEG: walk the segments to the frame header (SOF0–SOF15, not DHT/JPG/DAC).
      let i = 2;
      while (i + 9 < bin.length && u8(i) === 0xff) {
        const m = u8(i + 1);
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          h = be16(i + 5);
          w = be16(i + 7);
          break;
        }
        i += 2 + be16(i + 2);
      }
    }
    return w > 0 && h > 0 ? w / h : 1;
  } catch {
    return 1;
  }
}

const STAMP = stampPaths();
/** The brand mark as an SVG string (widget header). */
export function stampSvg(color: string, star = "#F27655") {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 72 72"><g transform="rotate(${STAMP.tilt} 32 32)"><path d="${STAMP.outer}${STAMP.window}" fill="${color}" fill-rule="evenodd"/><polygon points="${STAMP.star}" fill="${star}" stroke="${star}" stroke-width="${STAMP.starRound}" stroke-linejoin="round"/></g></svg>`;
}
