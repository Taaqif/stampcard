import { useState } from "react";
import type { Card } from "@stampcard/shared";
import { readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";

type Props = {
  card: Pick<Card, "id" | "name" | "color" | "hasLogo" | "updatedAt">;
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

/**
 * The card's logo: square ones in a circle, wide or tall ones in a rounded box of their own shape (whole image, no
 * padding, no background: white behind it bled out at the rounded edges as a faint ring). No logo: the initial in a
 * ring like a stamp.
 */
export function CardLogo({ card, className, style }: Props) {
  const fg = readableOn(card.color);
  const src = `/api/cards/${card.id}/logo?v=${encodeURIComponent(card.updatedAt)}`;
  const [ratio, setRatio] = useState<number | undefined>(() => ratios.get(src));
  if (card.hasLogo) {
    const r = ratio ?? 1;
    const round = r > 0.85 && r < 1.2;
    return (
      <img
        onLoad={(e) => {
          const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
          if (!w || !h) return;
          remember(src, w / h);
          setRatio(w / h);
        }}
        src={src}
        alt=""
        loading="lazy"
        style={{
          ...(round ? null : { width: "auto", aspectRatio: Math.min(Math.max(r, 0.6), 3) }),
          // Shape not known yet (first time this logo is seen): show it once it is, rather than resize it in view.
          ...(ratio === undefined ? { opacity: 0 } : null),
          ...style,
        }}
        className={cn("size-12 shrink-0", round ? "rounded-full object-cover" : "rounded-xl object-contain", className)}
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
