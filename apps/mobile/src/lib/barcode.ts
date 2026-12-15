import { BARCODE_2D, BWIP_ID, encoderText, guessBarcodeFormat, type BarcodeFormat } from "@stampcard/shared";
import { toSVG } from "bwip-js/generic";

/** Retail codes print their digits under the bars (with the long guard bars), like on grocery packaging. */
export const RETAIL = new Set<BarcodeFormat>(["EAN_13", "EAN_8", "UPC_A", "UPC_E"]);

export type RenderedBarcode = { svg: string; width: number; height: number; is2d: boolean };

const cache = new Map<string, RenderedBarcode | { error: string }>();

/**
 * Barcode as an SVG string (all glyphs are paths, so no fonts needed). Same encoder options as the web app.
 * `color` recolours the bars (decorative previews); scannable codes stay black on white.
 */
export function renderBarcode(
  format: BarcodeFormat,
  value: string,
  opts: { retailText?: boolean; color?: string } = {},
): RenderedBarcode | { error: string } {
  const key = `${format}|${value}|${opts.retailText ? 1 : 0}|${opts.color ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let out: RenderedBarcode | { error: string };
  try {
    const is2d = BARCODE_2D.has(format);
    const withText = !!opts.retailText && RETAIL.has(format);
    let svg = toSVG({
      bcid: BWIP_ID[format],
      text: encoderText(format, value),
      scale: 3,
      ...(is2d || format === "PDF_417" ? {} : { height: format === "EAN_8" || format === "UPC_E" ? 14 : 22 }),
      includetext: withText,
      ...(withText ? { textsize: 9, textgaps: 2 } : {}),
      // EAN-13 prints its first digit to the left of the bars, which leaves the bars off-centre: give the right
      // side the same room (the left margin is 31 units at scale 3).
      ...(withText && format === "EAN_13" ? { paddingright: 31 / 3 } : {}),
      paddingwidth: 0,
      paddingheight: 0,
    });
    if (opts.color) svg = svg.replaceAll("#000000", opts.color);
    const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
    out = { svg, width: Number(m?.[1]) || 100, height: Number(m?.[2]) || 100, is2d };
  } catch (e) {
    out = { error: e instanceof Error ? e.message.replace(/^bwipp\.\w+#\d+:\s*/, "") : "Can't draw this barcode" };
  }
  if (cache.size > 200) cache.clear();
  cache.set(key, out);
  return out;
}

/** EAN/UPC whose digits are already printed under the bars, so the big number would just repeat them. */
export const digitsInBarcode = (format: BarcodeFormat | null, number: string) =>
  !!format && RETAIL.has(format) && guessBarcodeFormat(number) === format;
