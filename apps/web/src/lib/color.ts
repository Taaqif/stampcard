import { isUsableCardColor, logoPalette } from "@stampcard/shared";

// Pure helpers live in @stampcard/shared (also used by the mobile app).
export { CARD_COLORS, cardForeground, colorFor, isUsableCardColor, mergeColors, readableOn, similarColor } from "@stampcard/shared";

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

/** A logo's colours, most prominent first (see logoPalette). Empty if it can't be read. */
export async function logoColors(src: string, max = 6): Promise<string[]> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const size = 64;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, size, size);
    return logoPalette(ctx.getImageData(0, 0, size, size).data, 4, max);
  } catch {
    return [];
  }
}
