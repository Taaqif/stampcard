/** Pick black or white text for a background, using WCAG relative luminance. */
export function readableOn(hex: string): "#ffffff" | "#0a0a0a" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#ffffff";
  const n = Number.parseInt(m[1]!, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
  // Brand-style cards read best in white. Card text is large and bold, so white is fine down to
  // 3:1 contrast (WCAG large text); below that (yellows, pastels) switch to black.
  return 1.05 / (L + 0.05) >= 3 ? "#ffffff" : "#0a0a0a";
}

/** Bold, saturated presets that look good as full-bleed card colours. */
export const CARD_COLORS = [
  "#0a0a0a",
  "#00704a",
  "#f5c518",
  "#e4002b",
  "#006491",
  "#ff6b00",
  "#7b2cbf",
  "#e91e63",
  "#00a3ad",
  "#1d4ed8",
  "#65a30d",
  "#78350f",
];

/** Deterministic colour from a name, for cards created without one. */
export function colorFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CARD_COLORS[h % CARD_COLORS.length]!;
}

function luminance(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

/** White/near-white makes a poor full-bleed card colour (e.g. a site whose theme-color is #fff). */
export const isUsableCardColor = (hex: string) => /^#[0-9a-f]{6}$/i.test(hex) && luminance(hex) < 0.8;

/** Two colours a human would call the same (for de-duplicating swatches). */
export function similarColor(a: string, b: string) {
  const p = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!) < 28;
}

/** Text on a card: "auto" picks black or white for contrast (readableOn); "light" = white, "dark" = black. */
export const TEXT_COLORS = ["auto", "light", "dark"] as const;
export type TextColor = (typeof TEXT_COLORS)[number];

/** The text colour on a card: the user's choice, or black / white for contrast. */
export function cardForeground(color: string, textColor?: TextColor | null): "#ffffff" | "#0a0a0a" {
  if (textColor === "light") return "#ffffff";
  if (textColor === "dark") return "#0a0a0a";
  return readableOn(color);
}

const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/**
 * A logo's colours, most prominent first, from its pixels (`channels` per pixel: 4 RGBA, 3 RGB, 2 grey+alpha,
 * 1 grey). Transparent and near-white pixels are skipped; the rest are grouped into coarse buckets weighted towards
 * saturated colours. Only colours usable as a card colour, each clearly different from the ones before it.
 */
export function logoPalette(data: ArrayLike<number>, channels: number, max = 6): string[] {
  const buckets = new Map<number, { w: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let p = 0; p + channels <= data.length; p += channels) {
    const grey = channels <= 2;
    const r = data[p]!;
    const g = grey ? r : data[p + 1]!;
    const b = grey ? r : data[p + 2]!;
    const a = channels === 4 ? data[p + 3]! : channels === 2 ? data[p + 1]! : 255;
    if (a < 200 || (r > 235 && g > 235 && b > 235)) continue;
    const hi = Math.max(r, g, b);
    const sat = hi === 0 ? 0 : (hi - Math.min(r, g, b)) / hi;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const w = 1 + sat * 4;
    const e = buckets.get(key) ?? { w: 0, r: 0, g: 0, b: 0 };
    e.w += w;
    e.r += r * w;
    e.g += g * w;
    e.b += b * w;
    buckets.set(key, e);
    total += w;
  }
  const out: string[] = [];
  const ranked = [...buckets.values()].sort((a, z) => z.w - a.w);
  for (const e of ranked) {
    if (out.length >= max || e.w < Math.max(8, total * 0.02)) break;
    const c = toHex(e.r / e.w, e.g / e.w, e.b / e.w);
    if (!isUsableCardColor(c) || out.some((o) => distinct(o, c) < 60)) continue;
    out.push(c);
  }
  return out;
}

/** Distance between two colours (RGB). */
function distinct(a: string, b: string) {
  const p = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!, x[2]! - y[2]!);
}

/** Up to `max` swatches: the given colours first (e.g. the site's theme colour), then the logo's, without repeats. */
export function mergeColors(max: number, ...lists: (readonly (string | null | undefined)[])[]): string[] {
  const out: string[] = [];
  for (const list of lists)
    for (const c of list) {
      const v = c?.toLowerCase();
      if (!v || !isUsableCardColor(v) || out.some((o) => similarColor(o, v))) continue;
      out.push(v);
      if (out.length >= max) return out;
    }
  return out;
}
