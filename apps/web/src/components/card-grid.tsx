import { BARCODE_2D, type Card, type WalletLayout } from "@stampcard/shared";
import { CalendarClock, Users } from "lucide-react";
import { Link } from "react-router";
import { readableOn } from "@/lib/color";
import { startCardTransition, useTileTransition } from "@/lib/transitions";
import { expiryStatus } from "@/lib/expiry";
import { cn } from "@/lib/utils";
import { Barcode } from "./barcode";
import { CardLogo } from "./card-logo";

// Named (view-transition) text is w-fit: the snapshot box must hug the text, or the morph animates
// a full-width box and the name drifts toward the edge instead of landing on the open card's title.

/** Wallet cards in the user's chosen layout. Favouriting lives on the open card, not here. */
export function CardGrid({ cards, layout }: { cards: Card[]; layout: WalletLayout }) {
  if (layout === "list") {
    return (
      // Dark mode: a faint light hairline round the list and between rows, so near-black cards don't melt
      // into the page (the shadow/black ring that does this in light mode is invisible on dark).
      <ul className="overflow-hidden rounded-[1.75rem] shadow-xl shadow-black/10 ring-1 ring-black/5 dark:divide-y dark:divide-white/[0.06] dark:ring-white/10">
        {cards.map((card) => (
          // Corners on the rows themselves, not just the list's clip: view-transition snapshots ignore
          // ancestor clipping, so the end rows would morph square and snap round when the animation ends.
          <li key={card.id} className="min-w-0 first:[&>a]:rounded-t-[1.75rem] last:[&>a]:rounded-b-[1.75rem]">
            <ListRow card={card} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul
      className={cn(
        "grid gap-3 sm:gap-4",
        // Phones stack, larger phones 50/50, desktop 3-up — same for both tile styles so heights match.
        "sm:grid-cols-2 lg:grid-cols-3",
      )}
    >
      {cards.map((card) => (
        <li key={card.id} className="min-w-0">
          {layout === "centered" && <CenteredTile card={card} />}
          {layout === "card" && <RealCardTile card={card} />}
        </li>
      ))}
    </ul>
  );
}

/** Expiry warning beats "shared by"; otherwise a masked number. */
function subtitle(card: Card, opts: { number?: boolean } = {}) {
  const expiry = expiryStatus(card.expiresOn);
  if (expiry && expiry.state !== "ok") return { icon: CalendarClock, text: expiry.label };
  if (!card.isOwner) return { icon: Users, text: card.ownerName };
  if (opts.number) return { icon: null, text: maskNumber(card.number) };
  return null;
}

const maskNumber = (n: string) => (n.length > 6 ? `•••• ${n.slice(-4)}` : n);

function Subtitle({ card, number, className }: { card: Card; number?: boolean; className?: string }) {
  const s = subtitle(card, { number });
  if (!s) return null;
  const Icon = s.icon;
  return (
    <p className={cn("flex min-w-0 items-center gap-1 text-xs font-semibold opacity-80", className)}>
      {Icon && <Icon className="size-3 shrink-0" />}
      <span className="truncate">{s.text}</span>
    </p>
  );
}

/** Shared tile shape: one fixed height for both tile styles, so rows line up and stay compact. */
const TILE_SHAPE = "h-36 rounded-2xl";

const tileBase =
  "overflow-hidden shadow-lg shadow-black/10 dark:ring-1 dark:ring-white/10 transition outline-none hover:-translate-y-0.5 hover:shadow-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.98]";

function TileLink({ card, className, children }: { card: Card; className: string; children: React.ReactNode }) {
  const vt = useTileTransition(card.id);
  return (
    <Link
      to={`/cards/${card.id}`}
      state={{ fromWallet: true }}
      viewTransition
      onClick={(e) => startCardTransition(card.id, card.color, e.currentTarget)}
      className={cn(tileBase, "w-full min-w-0", className)}
      style={{ backgroundColor: card.color, color: readableOn(card.color), ...vt.surface }}
    >
      {children}
    </Link>
  );
}

/** App-icon style: big logo in the middle, name underneath. */
function CenteredTile({ card }: { card: Card }) {
  const vt = useTileTransition(card.id);
  return (
    <TileLink
      card={card}
      className={cn(TILE_SHAPE, "flex flex-col items-center justify-center gap-2 p-3.5 text-center")}
    >
      <CardLogo card={card} className="size-14 text-2xl" style={vt.logo} />
      <div className="w-full min-w-0">
        <p
          className="mx-auto w-fit max-w-full truncate text-lg leading-tight font-extrabold tracking-tight"
          style={vt.name}
        >
          {card.name}
        </p>
        <Subtitle card={card} className="justify-center" />
      </div>
    </TileLink>
  );
}

/** Details worth a glance on the tile (never secret ones). */
const GLANCE = ["Balance", "Points", "Tier"];

/** Looks like a physical loyalty card: logo + name, glanceable details, and a barcode strip. */
function RealCardTile({ card }: { card: Card }) {
  const vt = useTileTransition(card.id);
  const expiry = expiryStatus(card.expiresOn);
  const alert = expiry && expiry.state !== "ok" ? expiry : null;
  // At most two chips on one line (expiry warning first), so the tile never grows past its fixed height.
  const chips = card.fields.filter((f) => !f.secret && f.value && GLANCE.includes(f.label)).slice(0, alert ? 1 : 2);
  const is2d = !!card.barcodeFormat && BARCODE_2D.has(card.barcodeFormat);
  return (
    <TileLink card={card} className={cn(TILE_SHAPE, "flex flex-col gap-2 overflow-hidden p-3.5")}>
      <div className="flex min-w-0 items-center gap-3">
        <CardLogo card={card} className="size-10 text-lg" style={vt.logo} />
        <div className="min-w-0">
          <p className="w-fit max-w-full truncate text-lg leading-tight font-extrabold tracking-tight" style={vt.name}>
            {card.name}
          </p>
          {!card.isOwner && (
            <p className="flex items-center gap-1 truncate text-xs font-semibold opacity-80">
              <Users className="size-3 shrink-0" /> {card.ownerName}
            </p>
          )}
        </div>
      </div>

      {(chips.length > 0 || alert) && (
        <div className="flex min-w-0 gap-1.5 overflow-hidden">
          {alert && (
            <span className="inline-flex min-w-0 shrink-0 items-center gap-1 rounded-full bg-black/25 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-white">
              <CalendarClock className="size-3 shrink-0" /> {alert.label}
            </span>
          )}
          {chips.map((f) => (
            <span
              key={f.label}
              className="min-w-0 truncate rounded-full bg-current/15 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap"
            >
              <span className="opacity-70">{f.label}</span> {f.value}
            </span>
          ))}
        </div>
      )}

      {/* Masked number + barcode preview drawn in the tile's text colour, see-through on the card colour.
          Preview only; the open card shows the scannable one. */}
      <div className="mt-auto flex items-end justify-between gap-4">
        <span className="font-mono text-xs font-bold tracking-wider opacity-80">{maskNumber(card.number)}</span>
        {card.barcodeFormat &&
          (is2d ? (
            <Barcode
              format={card.barcodeFormat}
              value={card.number}
              tint
              className="!mx-0 !size-8 shrink-0 opacity-40"
            />
          ) : (
            <Barcode
              format={card.barcodeFormat}
              value={card.number}
              tint
              stretch
              className="!h-7 !w-1/2 shrink-0 opacity-40 [&>svg]:!h-full"
            />
          ))}
      </div>
    </TileLink>
  );
}

/** The original stacked rows. */
function ListRow({ card }: { card: Card }) {
  const vt = useTileTransition(card.id);
  return (
    <Link
      to={`/cards/${card.id}`}
      state={{ fromWallet: true }}
      viewTransition
      onClick={(e) => startCardTransition(card.id, card.color, e.currentTarget)}
      className="flex items-center gap-4 px-5 py-4 transition-[filter] outline-none hover:brightness-105 focus-visible:brightness-110 active:brightness-95"
      style={{ backgroundColor: card.color, color: readableOn(card.color), ...vt.surface }}
    >
      <CardLogo card={card} style={vt.logo} />
      <div className="min-w-0">
        <p className="w-fit max-w-full truncate text-lg leading-tight font-extrabold tracking-tight" style={vt.name}>
          {card.name}
        </p>
        <Subtitle card={card} number className="text-sm" />
      </div>
    </Link>
  );
}
