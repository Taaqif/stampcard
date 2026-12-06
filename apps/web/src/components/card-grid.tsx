import type { Card } from "@stampcard/shared";
import { Star, Users } from "lucide-react";
import { Link } from "react-router";
import { useUpdateCard } from "@/hooks/use-cards";
import { readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";
import { CardLogo } from "./card-logo";

/** A rounded stack of full-bleed colour rows. */
export function CardStack({ cards }: { cards: Card[] }) {
  return (
    <ul className="overflow-hidden rounded-[1.75rem] bg-neutral-950 shadow-xl shadow-black/10 ring-1 ring-black/5">
      {cards.map((card) => (
        <CardRow key={card.id} card={card} />
      ))}
    </ul>
  );
}

function CardRow({ card }: { card: Card }) {
  const fg = readableOn(card.color);
  const update = useUpdateCard(card.id);
  const subtitle = card.isOwner ? (card.notes.split("\n")[0] || maskNumber(card.number)) : `Shared by ${card.ownerName}`;

  return (
    <li className="relative" style={{ backgroundColor: card.color, color: fg }}>
      <Link
        to={`/cards/${card.id}`}
        className="flex items-center gap-4 py-4 pr-20 pl-5 outline-none transition-[filter] hover:brightness-105 focus-visible:brightness-110 active:brightness-95"
      >
        <CardLogo card={card} />
        <div className="min-w-0">
          <p className="truncate text-lg leading-tight font-extrabold tracking-tight">{card.name}</p>
          <p className="flex items-center gap-1.5 truncate text-sm font-medium opacity-75">
            {!card.isOwner && <Users className="size-3.5 shrink-0" />}
            {subtitle}
          </p>
        </div>
      </Link>
      <button
        type="button"
        onClick={() => update.mutate({ favorite: !card.favorite })}
        aria-label={card.favorite ? `Remove ${card.name} from favourites` : `Add ${card.name} to favourites`}
        aria-pressed={card.favorite}
        className={cn(
          "absolute top-1/2 right-4 grid size-11 -translate-y-1/2 place-items-center rounded-xl transition",
          "bg-current/15 hover:bg-current/25 active:scale-95",
        )}
      >
        <Star className={cn("size-5", card.favorite && "fill-current")} strokeWidth={2.5} style={{ color: fg }} />
      </button>
    </li>
  );
}

function maskNumber(n: string) {
  return n.length > 8 ? `•••• ${n.slice(-4)}` : n;
}
