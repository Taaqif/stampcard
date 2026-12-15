import { BARCODE_2D, quietModules, RETAIL_FORMATS, retailArt, type BarcodeFormat } from "@stampcard/shared";
import { toSVG } from "bwip-js/browser";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { BWIP_ID, encoderText } from "@/lib/barcode";

type Props = {
  format: BarcodeFormat;
  value: string;
  className?: string;
  /** Fill the box exactly (thumbnail previews). Never use for the scannable checkout barcode. */
  stretch?: boolean;
  /** Draw in the current text colour instead of black (decorative previews on coloured tiles). */
  tint?: boolean;
};

export function Barcode({ format, value, className, stretch, tint }: Props) {
  const result = useMemo(() => {
    try {
      const is2d = BARCODE_2D.has(format);
      const retail = RETAIL_FORMATS.has(format);
      // bwip-js draws all glyphs as paths, so the SVG contains no user text — safe to inline.
      const svg = toSVG({
        bcid: BWIP_ID[format],
        text: encoderText(format, value),
        scale: 3,
        // Bar height for 1D codes. 2D codes and PDF417 size themselves, and bwip-js rejects an explicit
        // `height: undefined`, so leave the key out entirely for them.
        ...(is2d || format === "PDF_417" ? {} : { height: format === "EAN_8" || format === "UPC_E" ? 14 : 22 }),
        // EAN/UPC: asking for text is what turns on BWIPP's long start/centre/end guard bars. The digits are then
        // dropped (retailArt) and the page prints the number centred underneath.
        includetext: retail,
        ...(retail ? { textsize: 9, textgaps: 2 } : {}),
        // White either side of the bars (the code's quiet zone), so it never runs to the edge of its box; not in
        // the decorative thumbnails.
        paddingwidth: stretch || tint ? 0 : quietModules(format),
        paddingheight: 0,
      });
      const art = retail ? retailArt(svg, 3, stretch || tint ? 0 : 11) : null;
      let out = art ? art.svg : svg;
      if (stretch) out = out.replace("<svg ", '<svg preserveAspectRatio="none" ');
      if (tint) out = out.replace("<svg ", '<svg fill="currentColor" ').replaceAll("#000000", "currentColor");
      const natural = Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(out)?.[1]) || undefined;
      // Square codes: size the box by the smaller of a comfortable width and the screen height (inline, so a
      // page's max-w classes can't stretch the box past the code and leave dead space around it).
      // Linear codes: about as wide as the number printed under them, and never past 2× natural size
      // (short symbols like EAN-8 would otherwise balloon).
      const maxWidth = stretch
        ? undefined
        : is2d
          ? "min(20rem, 45vh)"
          : `min(24rem, ${natural ? `${natural * 2}px` : "100%"})`;
      return { svg: out, is2d, maxWidth };
    } catch (e) {
      return { error: e instanceof Error ? e.message.replace(/^bwipp\.\w+#\d+:\s*/, "") : "Can't render barcode" };
    }
  }, [format, value, stretch, tint]);

  if ("error" in result) {
    return (
      <div
        className={cn(
          "rounded-xl border border-dashed border-destructive/40 p-4 text-center text-sm text-destructive",
          className,
        )}
      >
        Couldn't draw this barcode: {result.error}
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={`${format} barcode`}
      // Stretched previews sit where the parent puts them (tile: hard right); real codes centre.
      className={cn("[&>svg]:block [&>svg]:h-auto [&>svg]:w-full w-full", !stretch && "mx-auto", className)}
      style={result.maxWidth ? { maxWidth: result.maxWidth } : undefined}
      dangerouslySetInnerHTML={{ __html: result.svg }}
    />
  );
}
