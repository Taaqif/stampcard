import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { decodePng } from "./logo-color";

/** Below this alpha a pixel counts as empty. */
const CLEAR = 16;

/**
 * Crop away transparent margins round a logo (many sites pad theirs heavily), so it fills its badge. Only fully
 * see-through edges go: a solid background, even white, is part of the logo's shape and is kept.
 * Returns the original uri when there's nothing worth trimming or the image can't be read.
 */
export async function trimLogo(uri: string): Promise<string> {
  try {
    const img = await ImageManipulator.manipulate(uri).renderAsync();
    const saved = await img.saveAsync({ format: SaveFormat.PNG, base64: true });
    if (!saved.base64) return uri;
    const px = decodePng(Uint8Array.from(atob(saved.base64), (c) => c.charCodeAt(0)));
    if (!px || (px.ch !== 4 && px.ch !== 2)) return uri; // no alpha channel: nothing transparent
    const a = px.ch - 1;
    let x0 = px.w;
    let y0 = px.h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < px.h; y++) {
      for (let x = 0; x < px.w; x++) {
        if (px.data[(y * px.w + x) * px.ch + a]! < CLEAR) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return uri; // fully transparent
    // Keep a hair of margin so anti-aliased edges aren't clipped.
    const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02);
    x0 = Math.max(0, x0 - m);
    y0 = Math.max(0, y0 - m);
    x1 = Math.min(px.w - 1, x1 + m);
    y1 = Math.min(px.h - 1, y1 + m);
    const width = x1 - x0 + 1;
    const height = y1 - y0 + 1;
    // Not worth a new file for a pixel or two.
    if (px.w - width < 4 && px.h - height < 4) return uri;
    const out = await ImageManipulator.manipulate(uri).crop({ originX: x0, originY: y0, width, height }).renderAsync();
    return (await out.saveAsync({ format: SaveFormat.PNG })).uri;
  } catch {
    return uri;
  }
}
