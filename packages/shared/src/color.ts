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
