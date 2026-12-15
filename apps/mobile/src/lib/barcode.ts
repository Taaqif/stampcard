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

/**
 * An EAN/UPC drawn as plain geometry, for the iOS widget (Core Image can't draw these, and WidgetKit can't show
 * an SVG). Same drawing as renderBarcode(retailText), measured in modules (one thin bar = 1):
 * bars are [x, width, bottom] (all start at the top), digits are where each printed digit sits (centre x, size).
 */
export type RetailBars = {
  w: number;
  h: number;
  bars: [number, number, number][];
  digits: { c: string; x: number; s: number }[];
};

/**
 * Where bwip-js puts each printed digit (centre x in modules, measured from the first bar; text size 9). The
 * values are what its encoder reports for these symbols: the first digit sits in the left margin, the others
 * under their half of the bars. UPC-E isn't drawn this way.
 */
function digitSpots(format: BarcodeFormat, value: string): { c: string; x: number; s: number }[] {
  const at = (i: number, x: number, s = 9) => ({ c: value[i] ?? "", x, s });
  if (format === "EAN_13" && value.length === 13)
    return [at(0, -7.75), ...[...Array(6)].map((_, k) => at(1 + k, 7.25 + 7 * k)), ...[...Array(6)].map((_, k) => at(7 + k, 53.25 + 7 * k))];
  if (format === "EAN_8" && value.length === 8)
    return [...[...Array(4)].map((_, k) => at(k, 7.25 + 7 * k)), ...[...Array(4)].map((_, k) => at(4 + k, 39.25 + 7 * k))];
  if (format === "UPC_A" && value.length === 12)
    return [at(0, -5.75, 7.5), ...[...Array(5)].map((_, k) => at(1 + k, 14.25 + 7 * k)), ...[...Array(5)].map((_, k) => at(6 + k, 53.25 + 7 * k)), at(11, 101.25, 7.5)];
  return [];
}

export function retailBars(format: BarcodeFormat, value: string): RetailBars | null {
  if (!digitsInBarcode(format, value)) return null;
  const r = renderBarcode(format, value, { retailText: true });
  if ("error" in r) return null;
  const SCALE = 3; // renderBarcode draws one module as 3 SVG units
  // Bars are vertical strokes grouped by width: <path stroke-width="3|6|9|12" d="M<x> <bottom>L<x> 0 ...">.
  const bars: [number, number, number][] = [];
  for (const m of r.svg.matchAll(/<path stroke="#000000" stroke-width="([\d.]+)" d="([^"]+)"/g)) {
    const w = Number(m[1]) / SCALE;
    for (const l of m[2]!.matchAll(/M([\d.]+) ([\d.]+)L[\d.]+ 0/g)) bars.push([Number(l[1]) / SCALE - w / 2, w, Number(l[2]) / SCALE]);
  }
  if (!bars.length) return null;
  bars.sort((a, b) => a[0] - b[0]);
  const start = bars[0]![0];
  const digits = digitSpots(format, value).map(({ c, x, s }) => ({ c, x: start + x, s }));
  if (!digits.length) return null;
  return { w: r.width / SCALE, h: r.height / SCALE, bars, digits };
}
