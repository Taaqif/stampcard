import { BARCODE_2D, BWIP_ID, encoderText, quietModules, RETAIL_FORMATS, retailArt, type BarcodeFormat } from "@stampcard/shared";
import { toSVG } from "bwip-js/generic";


/**
 * White kept beside the bars inside the image, in modules. Small on purpose: the white panel / screen around the code
 * supplies the rest, so the bars fill as much of the width as possible without touching the edge.
 */
const QUIET = 4;
const quiet = (format: BarcodeFormat) => Math.min(quietModules(format), QUIET);

export type RenderedBarcode = { svg: string; width: number; height: number; is2d: boolean; bars?: [number, number, number][] };

const cache = new Map<string, RenderedBarcode | { error: string }>();

/**
 * Barcode as an SVG string (all glyphs are paths, so no fonts needed). Same encoder options as the web app.
 * `color` recolours the bars (decorative previews); scannable codes stay black on white.
 */
export function renderBarcode(format: BarcodeFormat, value: string, opts: { color?: string } = {}): RenderedBarcode | { error: string } {
  const key = `${format}|${value}|${opts.color ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let out: RenderedBarcode | { error: string };
  try {
    const is2d = BARCODE_2D.has(format);
    const retail = RETAIL_FORMATS.has(format);
    let svg = toSVG({
      bcid: BWIP_ID[format],
      text: encoderText(format, value),
      scale: 3,
      ...(is2d || format === "PDF_417" ? {} : { height: format === "EAN_8" || format === "UPC_E" ? 14 : 22 }),
      // EAN/UPC: asking for text is what turns on the long guard bars. The digits are then dropped (see retailArt)
      // and printed by the screen instead, centred under the bars.
      includetext: retail,
      ...(retail ? { textsize: 9, textgaps: 2 } : {}),
      // White either side of the bars (the quiet zone), except in decorative tinted previews.
      paddingwidth: opts.color ? 0 : quiet(format),
      paddingheight: 0,
    });
    const art = retail ? retailArt(svg, 3, opts.color ? 0 : QUIET) : null;
    if (art) svg = art.svg;
    if (opts.color) svg = svg.replaceAll("#000000", opts.color);
    const m = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg);
    out = { svg, width: Number(m?.[1]) || 100, height: Number(m?.[2]) || 100, is2d, ...(art ? { bars: art.bars } : {}) };
  } catch (e) {
    out = { error: e instanceof Error ? e.message.replace(/^bwipp\.\w+#\d+:\s*/, "") : "Can't draw this barcode" };
  }
  if (cache.size > 200) cache.clear();
  cache.set(key, out);
  return out;
}

/** A linear barcode as plain geometry for the iOS widget, which draws the bars itself: see retailArt in the shared package. */
export type RetailBars = { w: number; h: number; bars: [number, number, number][] };

/**
 * Any linear code (EAN/UPC with their long guard bars, Code 128, Code 39, Codabar, ITF…) as bars, so the iOS widget
 * can draw every format the app can, like the Android widget. Null for 2D codes and PDF417 (Core Image draws those).
 */
export function linearBars(format: BarcodeFormat, value: string): RetailBars | null {
  if (BARCODE_2D.has(format) || format === "PDF_417") return null;
  const r = renderBarcode(format, value);
  if ("error" in r) return null;
  const art = r.bars ? { width: r.width, height: r.height, bars: r.bars } : retailArt(r.svg, 3, QUIET);
  if (!art) return null;
  return { w: art.width / 3, h: art.height / 3, bars: art.bars };
}
