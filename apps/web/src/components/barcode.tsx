import { BARCODE_2D, type BarcodeFormat } from "@stampcard/shared";
import { toSVG } from "bwip-js/browser";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { BWIP_ID, encoderText } from "@/lib/barcode";

type Props = { format: BarcodeFormat; value: string; className?: string };

export function Barcode({ format, value, className }: Props) {
  const result = useMemo(() => {
    try {
      const is2d = BARCODE_2D.has(format);
      // bwip-js draws all glyphs as paths, so the SVG contains no user text — safe to inline.
      const svg = toSVG({
        bcid: BWIP_ID[format],
        text: encoderText(format, value),
        scale: 3,
        ...(is2d ? {} : { height: format === "PDF_417" ? undefined : 22 }),
        includetext: false,
        paddingwidth: 0,
        paddingheight: 0,
      });
      return { svg, is2d };
    } catch (e) {
      return { error: e instanceof Error ? e.message.replace(/^bwipp\.\w+#\d+:\s*/, "") : "Can't render barcode" };
    }
  }, [format, value]);

  if ("error" in result) {
    return (
      <div className={cn("rounded-xl border border-dashed border-destructive/40 p-4 text-center text-sm text-destructive", className)}>
        Couldn't draw this barcode: {result.error}
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={`${format} barcode`}
      className={cn(
        "[&>svg]:block [&>svg]:h-auto [&>svg]:w-full",
        result.is2d ? "mx-auto aspect-square w-full max-w-72" : "w-full",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: result.svg }}
    />
  );
}
