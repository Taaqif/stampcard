import { useState } from "react";
import { type Card, type LogoShape, RECT_RADIUS, RECT_RATIO, resolveLogoShape, SQUARE_RADIUS } from "@stampcard/shared";
import { readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";

type Props = {
  card: Pick<Card, "id" | "name" | "color" | "hasLogo" | "updatedAt"> & { logoShape?: LogoShape };
  className?: string;
  /** Extra classes when drawn as a rectangle (e.g. a smaller height in list rows, so every shape fits one slot). */
  rectClassName?: string;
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
 * A logo image in a shape: the given one, or the best guess (see guessLogoShape). Circle and square are filled by
 * the logo; the rectangle is a 2:1 white plate with the whole logo fitted inside.
 */
export function LogoImage({
  src,
  shape,
  className,
  rectClassName,
  style,
  onRatio,
}: {
  src: string;
  shape?: LogoShape;
  className?: string;
  rectClassName?: string;
  style?: React.CSSProperties;
  onRatio?: (ratio: number) => void;
}) {
  const [ratio, setRatio] = useState<number | undefined>(() => ratios.get(src));
  const known = ratios.get(src) ?? ratio;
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
        ...(drawn === "rect"
          ? {
              width: "auto",
              aspectRatio: RECT_RATIO,
              background: "#fff",
              // Percentages here are of the width (twice the height): a tenth of the height of padding all round.
              padding: `${10 / RECT_RATIO}%`,
              borderRadius: `${(RECT_RADIUS / RECT_RATIO) * 100}% / ${RECT_RADIUS * 100}%`,
            }
          : null),
        ...(drawn === "rounded" ? { borderRadius: `${SQUARE_RADIUS * 100}%` } : null),
        // Shape not known yet (first time this logo is seen, shape left to the guess): show it once it is, rather
        // than change shape in view.
        ...(known === undefined && (!shape || shape === "auto") ? { opacity: 0 } : null),
        ...style,
      }}
      className={cn(
        "size-12 shrink-0",
        drawn === "circle" ? "rounded-full object-cover" : drawn === "rounded" ? "object-cover" : "object-contain",
        className,
        drawn === "rect" && rectClassName,
      )}
    />
  );
}

/** The card's logo in its shape (see LogoImage); no logo: the initial in a ring like a stamp. */
export function CardLogo({ card, className, rectClassName, style }: Props) {
  const fg = readableOn(card.color);
  if (card.hasLogo) {
    return (
      <LogoImage
        src={`/api/cards/${card.id}/logo?v=${encodeURIComponent(card.updatedAt)}`}
        shape={card.logoShape}
        className={className}
        rectClassName={rectClassName}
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
