import { useState } from "react";
import { type Card, type LogoShape, resolveLogoShape } from "@stampcard/shared";
import { readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";

type Props = {
  card: Pick<Card, "id" | "name" | "color" | "hasLogo" | "updatedAt"> & { logoShape?: LogoShape };
  className?: string;
  style?: React.CSSProperties;
};

/**
 * Width ÷ height of each logo seen, by URL (a URL changes with the logo), kept across reloads. With it the logo
 * has its shape from the first frame: no square box snapping wide once the image loads, which also threw off the
 * card's open / close transition.
 */
const STORE = "stampcard-logo-ratios";
const ratios: Map<string, number> = (() => {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(STORE) ?? "{}") as Record<string, number>));
  } catch {
    return new Map();
  }
})();
function remember(src: string, ratio: number) {
  if (ratios.get(src) === ratio) return;
  ratios.set(src, ratio);
  // Oldest first in a Map: keep the newest few hundred.
  while (ratios.size > 300) ratios.delete(ratios.keys().next().value!);
  try {
    localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(ratios)));
  } catch {
    /* storage full: fine, it's only a hint */
  }
}

/** Width ÷ height of a logo already seen (by URL). */
export const knownLogoRatio = (src: string | null | undefined) => (src ? ratios.get(src) : undefined);

/**
 * A logo image in a shape: the given one, or the best guess (square-ish logos in a circle, others in a rounded box
 * of their own proportions). Circle and rounded fill a square; rectangle shows the whole image. No padding and no
 * background: white behind it bled out at the rounded edges as a faint ring.
 */
export function LogoImage({
  src,
  shape,
  className,
  style,
  onRatio,
}: {
  src: string;
  shape?: LogoShape;
  className?: string;
  style?: React.CSSProperties;
  onRatio?: (ratio: number) => void;
}) {
  const [ratio, setRatio] = useState<number | undefined>(() => ratios.get(src));
  const known = ratios.get(src) ?? ratio;
  const r = known ?? 1;
  const drawn = resolveLogoShape(shape, known);
  return (
    <img
      onLoad={(e) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        if (!w || !h) return;
        remember(src, w / h);
        setRatio(w / h);
        onRatio?.(w / h);
      }}
      src={src}
      alt=""
      loading="lazy"
      style={{
        ...(drawn === "rect" ? { width: "auto", aspectRatio: Math.min(Math.max(r, 0.6), 3) } : null),
        ...(drawn === "rounded" ? { borderRadius: "24%" } : null),
        // Shape not known yet (first time this logo is seen): show it once it is, rather than resize it in view.
        ...(known === undefined && (!shape || shape === "auto" || shape === "rect") ? { opacity: 0 } : null),
        ...style,
      }}
      className={cn(
        "size-12 shrink-0",
        drawn === "circle" ? "rounded-full object-cover" : drawn === "rounded" ? "object-cover" : "rounded-xl object-contain",
        className,
      )}
    />
  );
}

/** The card's logo in its shape (see LogoImage); no logo: the initial in a ring like a stamp. */
export function CardLogo({ card, className, style }: Props) {
  const fg = readableOn(card.color);
  if (card.hasLogo) {
    return (
      <LogoImage
        src={`/api/cards/${card.id}/logo?v=${encodeURIComponent(card.updatedAt)}`}
        shape={card.logoShape}
        className={className}
        style={style}
      />
    );
  }
  return (
    <div
      aria-hidden
      className={cn("grid size-12 shrink-0 place-items-center rounded-full border-2 text-xl font-black", className)}
      style={{ borderColor: fg, color: fg, ...style }}
    >
      {card.name.trim().charAt(0).toUpperCase() || "?"}
    </div>
  );
}
