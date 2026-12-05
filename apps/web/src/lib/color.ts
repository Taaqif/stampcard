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
  // Contrast vs white = 1.05/(L+.05); vs black = (L+.05)/.05. Prefer white unless black clearly wins.
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) * 1.4 ? "#0a0a0a" : "#ffffff";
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
