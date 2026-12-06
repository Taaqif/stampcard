import { useMemo } from "react";
import { stampPaths, type StampGeometry } from "@/lib/stamp.mjs";
import { cn } from "@/lib/utils";

const DEFAULT_PATHS = stampPaths();

/** Brand palette. Geometry: lib/stamp.mjs (shared with scripts/brand.mjs, which renders the static icons). */
export const BRAND = { charcoal: "#0F1115", coral: "#F27655", light: "#F5F5F5" } as const;

/**
 * The stamp mark: tilted postage stamp with a wavy perforated edge and a rounded star. The stamp uses
 * currentColor (follows text colour / theme); the star is coral unless `mono`.
 */
export function StampMark({
  className,
  style,
  mono = false,
  paper,
  outline,
  outlineWidth = 3,
  geometry,
}: {
  className?: string;
  style?: React.CSSProperties;
  mono?: boolean;
  /** Fill the stamp's window (CSS colour), so it reads as a solid stamp on top of other things. */
  paper?: string;
  /** Border tracing the perforated edge (CSS colour): a stroke of the outer edge, drawn behind the stamp. */
  outline?: string;
  /** How far the outline extends past the edge, in the mark's 64-unit box. */
  outlineWidth?: number;
  /** Override the geometry (brand lab); defaults to the shipped mark. */
  geometry?: StampGeometry;
}) {
  const STAMP = useMemo(() => (geometry ? stampPaths(geometry) : DEFAULT_PATHS), [geometry]);
  const star = mono ? "currentColor" : BRAND.coral;
  return (
    <svg viewBox="0 0 64 64" className={className} style={style} overflow="visible" aria-hidden>
      <g transform={`rotate(${STAMP.tilt} 32 32)`}>
        {outline && (
          <path
            d={STAMP.outer}
            style={{ fill: outline, stroke: outline }}
            strokeWidth={outlineWidth * 2}
            strokeLinejoin="round"
          />
        )}
        {paper && <path d={STAMP.window} style={{ fill: paper }} />}
        <path d={STAMP.outer + STAMP.window} fill="currentColor" fillRule="evenodd" />
        <polygon points={STAMP.star} fill={star} stroke={star} strokeWidth={STAMP.starRound} strokeLinejoin="round" />
      </g>
    </svg>
  );
}

/** Mark + "Stamp Card" wordmark (login, about). Follows the current theme. */
export function BrandMark({ className, name = "Stamp Card" }: { className?: string; name?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <StampMark className="size-11 shrink-0" />
      <span className="text-2xl font-black tracking-tighter">{name}</span>
    </div>
  );
}
