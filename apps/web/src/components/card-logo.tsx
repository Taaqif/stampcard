import type { Card } from "@stampcard/shared";
import { readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";

type Props = {
  card: Pick<Card, "id" | "name" | "color" | "hasLogo" | "updatedAt">;
  className?: string;
  style?: React.CSSProperties;
};

/** Round badge: uploaded logo, or the card's initial in a ring like a stamp. */
export function CardLogo({ card, className, style }: Props) {
  const fg = readableOn(card.color);
  if (card.hasLogo) {
    return (
      <img
        src={`/api/cards/${card.id}/logo?v=${encodeURIComponent(card.updatedAt)}`}
        alt=""
        loading="lazy"
        style={style}
        className={cn("size-12 shrink-0 rounded-full bg-white object-cover ring-2 ring-white/80", className)}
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
