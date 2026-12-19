import { isUsableCardColor, logoPalette } from "@stampcard/shared";
import { unzlibSync } from "fflate";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

/**
 * The brand colour of a logo, found on the phone: the logo is shrunk to a tiny PNG, decoded here (no canvas in React
 * Native), and its pixels are bucketed with a bias to saturated colours. Same idea as the web's `dominantColor`.
 */

const SIZE = 48;

type Pixels = { data: Uint8Array; w: number; h: number; ch: number };

/** Minimal 8-bit PNG decoder: gray, gray+alpha, RGB and RGBA, any filter, non-interlaced. */
export function decodePng(png: Uint8Array): Pixels | null {
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let pos = 8;
  let w = 0;
  let h = 0;
  let depth = 0;
  let type = 0;
  let interlace = 0;
  const idat: Uint8Array[] = [];
  while (pos + 8 <= png.length) {
    const len = dv.getUint32(pos);
    const name = String.fromCharCode(png[pos + 4]!, png[pos + 5]!, png[pos + 6]!, png[pos + 7]!);
    const body = png.subarray(pos + 8, pos + 8 + len);
    if (name === "IHDR") {
      w = dv.getUint32(pos + 8);
      h = dv.getUint32(pos + 12);
      depth = png[pos + 16]!;
      type = png[pos + 17]!;
      interlace = png[pos + 20]!;
    } else if (name === "IDAT") idat.push(body);
    else if (name === "IEND") break;
    pos += 12 + len;
  }
  const ch = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[type];
  if (!w || !h || depth !== 8 || !ch || interlace) return null;
  const all = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of idat) (all.set(c, o), (o += c.length));
  const raw = unzlibSync(all);
  const stride = w * ch;
  const out = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? out[y * stride + x - ch]! : 0;
      const b = y > 0 ? out[(y - 1) * stride + x]! : 0;
      const c = x >= ch && y > 0 ? out[(y - 1) * stride + x - ch]! : 0;
      let v = raw[src + x]!;
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[y * stride + x] = v & 255;
    }
  }
  return { data: out, w, h, ch };
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

export async function dominantColor(uri: string): Promise<string | null> {
  try {
    const small = await ImageManipulator.manipulate(uri).resize({ width: SIZE, height: SIZE }).renderAsync();
    const saved = await small.saveAsync({ format: SaveFormat.PNG, base64: true });
    if (!saved.base64) return null;
    const px = decodePng(Uint8Array.from(atob(saved.base64), (c) => c.charCodeAt(0)));
    if (!px) return null;
    const buckets = new Map<number, { w: number; r: number; g: number; b: number }>();
    for (let i = 0; i < px.w * px.h; i++) {
      const p = i * px.ch;
      const gray = px.ch <= 2;
      const r = px.data[p]!;
      const g = gray ? r : px.data[p + 1]!;
      const b = gray ? r : px.data[p + 2]!;
      const a = px.ch === 4 ? px.data[p + 3]! : px.ch === 2 ? px.data[p + 1]! : 255;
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
    const c = hex(best.r / best.w, best.g / best.w, best.b / best.w);
    return isUsableCardColor(c) ? c : null;
  } catch {
    return null;
  }
}

/** The logo's colours, most prominent first (see logoPalette). Empty if it can't be read. */
export async function logoColors(uri: string, max = 6): Promise<string[]> {
  try {
    const small = await ImageManipulator.manipulate(uri).resize({ width: SIZE, height: SIZE }).renderAsync();
    const saved = await small.saveAsync({ format: SaveFormat.PNG, base64: true });
    if (!saved.base64) return [];
    const px = decodePng(Uint8Array.from(atob(saved.base64), (c) => c.charCodeAt(0)));
    return px ? logoPalette(px.data, px.ch, max) : [];
  } catch {
    return [];
  }
}
