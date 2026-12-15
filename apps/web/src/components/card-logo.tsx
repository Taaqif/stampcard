import { useState } from "react";
import type { Card } from "@stampcard/shared";
import { readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";

type Props = {
  card: Pick<Card, "id" | "name" | "color" | "hasLogo" | "updatedAt">;
  className?: string;
  style?: React.CSSProperties;
};

/** Round badge: uploaded logo, or the card's initial in a ring like a stamp. Wide or tall logos keep their own shape (rounded rectangle, whole image) instead of being cropped to a circle. */
export function CardLogo({ card, className, style }: Props) {
  const fg = readableOn(card.color);
  const [ratio, setRatio] = useState(1);
  if (card.hasLogo) {
    const round = ratio > 0.85 && ratio < 1.2;
    return (
      <img
        onLoad={(e) => {
          const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
          if (w && h) setRatio(w / h);
        }}
        src={`/api/cards/${card.id}/logo?v=${encodeURIComponent(card.updatedAt)}`}
        alt=""
        loading="lazy"
        style={{ ...(ratio > 1.2 ? { width: "auto", aspectRatio: Math.min(ratio, 2.2) } : null), ...style }}
        className={cn(
          "size-12 shrink-0 bg-white ring-2 ring-white",
          round ? "rounded-full object-cover" : "rounded-xl object-contain p-1",
          className,
        )}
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
