import { useId } from "react";
import { cn } from "@/lib/utils";

/** Brand palette (see scripts/brand.mjs, which renders the same mark to the static icon files). */
export const BRAND = { charcoal: "#0F1115", coral: "#F27655", light: "#F5F5F5" } as const;

// Geometry in a 64×64 box: a tilted postage stamp (perforated frame) with a rounded star. Keep in sync with
// scripts/brand.mjs.
const LO = 9;
const HI = 55;
const HOLES = 6;
const HOLE_R = 2.3;
const INSET = 6.6;
const holes = Array.from({ length: HOLES }, (_, i) => LO + ((HI - LO) * (i + 0.5)) / HOLES).flatMap((t) => [
  [t, LO],
  [t, HI],
  [LO, t],
  [HI, t],
]);
const starPoints = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  const r = i % 2 ? 4.9 : 10.6;
  return `${(32 + r * Math.cos(a)).toFixed(2)},${(32.8 + r * Math.sin(a)).toFixed(2)}`;
}).join(" ");

/**
 * The stamp mark. The stamp uses currentColor (so it follows text colour / theme); the star is coral unless
 * `mono`, in which case it matches the stamp.
 */
export function StampMark({
  className,
  mono = false,
  paper,
}: {
  className?: string;
  mono?: boolean;
  /** Fill the stamp's window (CSS colour), so it reads as a solid stamp on top of other things. */
  paper?: string;
}) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect x={LO} y={LO} width={HI - LO} height={HI - LO} rx="1.2" fill="#fff" />
        {holes.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={HOLE_R} fill="#000" />
        ))}
        <rect
          x={LO + INSET}
          y={LO + INSET}
          width={HI - LO - 2 * INSET}
          height={HI - LO - 2 * INSET}
          rx="1"
          fill="#000"
        />
      </mask>
      <g transform="rotate(-12 32 32)">
        {paper && (
          // Window only (not under the frame), so the perforations stay see-through.
          <rect
            x={LO + INSET - 0.5}
            y={LO + INSET - 0.5}
            width={HI - LO - 2 * INSET + 1}
            height={HI - LO - 2 * INSET + 1}
            style={{ fill: paper }}
          />
        )}
        <rect width="64" height="64" fill="currentColor" mask={`url(#${id})`} />
        <polygon
          points={starPoints}
          fill={mono ? "currentColor" : BRAND.coral}
          stroke={mono ? "currentColor" : BRAND.coral}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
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
