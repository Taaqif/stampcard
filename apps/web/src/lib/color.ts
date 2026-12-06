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

const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/**
 * Dominant brand colour of a logo: ignores transparent and near-white pixels, groups the rest
 * into coarse buckets weighted towards saturated colours, and averages the winning bucket.
 */
export async function dominantColor(src: string): Promise<string | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    const buckets = new Map<number, { w: number; r: number; g: number; b: number }>();
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
      if (a < 200 || (r > 235 && g > 235 && b > 235)) continue;
      const max = Math.max(r, g, b);
      const sat = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
      const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const w = 1 + sat * 4;
      const e = buckets.get(key) ?? { w: 0, r: 0, g: 0, b: 0 };
      e.w += w;
      e.r += r * w;
      e.g += g * w;
      e.b += b * w;
      buckets.set(key, e);
    }
    let best: { w: number; r: number; g: number; b: number } | undefined;
    for (const e of buckets.values()) if (!best || e.w > best.w) best = e;
    if (!best || best.w < 20) return null;
    const hex = toHex(best.r / best.w, best.g / best.w, best.b / best.w);
    return isUsableCardColor(hex) ? hex : null;
  } catch {
    return null;
  }
}
