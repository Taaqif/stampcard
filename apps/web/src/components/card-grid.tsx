import { cardForeground, BARCODE_2D, type Card, type WalletLayout } from "@stampcard/shared";
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarClock, Users } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { readableOn } from "@/lib/color";
import { fieldIcon } from "@/lib/field-icons";
import { startCardTransition, useTileTransition } from "@/lib/transitions";
import { expiryStatus } from "@/lib/expiry";
import { cn } from "@/lib/utils";
import { Barcode } from "./barcode";
import { CardLogo } from "./card-logo";

// Named (view-transition) text is w-fit: the snapshot box must hug the text, or the morph animates
// a full-width box and the name drifts toward the edge instead of landing on the open card's title.

/**
 * Wallet cards in the user's chosen layout. Favouriting lives on the open card, not here.
 * With `onReorder`, cards can be dragged into a new order (mouse: drag; touch: hold, then drag).
 */
export function CardGrid({
  cards: given,
  layout,
  onReorder,
}: {
  cards: Card[];
  layout: WalletLayout;
  onReorder?: (ids: string[]) => void;
}) {
  // The order as shown. A drop applies here in the same frame, so the cards never slip back to their old places
  // for a moment while the new order makes its way round through the saved preferences.
  const [dropped, setDropped] = useState<string[] | null>(null);
  const givenKey = given.map((c) => c.id).join();
  useEffect(() => setDropped(null), [givenKey]);
  const cards = useMemo(() => {
    if (!dropped) return given;
    const byId = new Map(given.map((c) => [c.id, c]));
    const ordered = dropped.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
    return ordered.length === given.length ? ordered : given;
  }, [given, dropped]);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 6 } }),
  );
  // Letting go of a drag must not open the card under the pointer. The click that follows the drop is swallowed by
  // a native listener on the window (capture phase), from the drag's start until a moment after the drop: React's
  // own handlers can miss it (the link is being moved by the reorder right then), and the browser would then follow
  // the link as a full page load, cancelling the order being saved.
  const unblock = useRef<(() => void) | null>(null);
  const onDragStart = () => {
    unblock.current?.();
    const block = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("click", block, true);
    unblock.current = () => window.removeEventListener("click", block, true);
  };
  const settle = () => {
    const done = unblock.current;
    unblock.current = null;
    setTimeout(() => done?.(), 300);
  };
  useEffect(() => () => unblock.current?.(), []);
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    settle();
    if (!over || active.id === over.id || !onReorder) return;
    const ids = cards.map((c) => c.id);
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    setDropped(next);
    onReorder(next);
  };
  const list = layout === "list";

  const grid = list ? (
    // Dark mode: a faint light hairline round the list and between rows, so near-black cards don't melt
    // into the page (the shadow/black ring that does this in light mode is invisible on dark).
    <ul
      className="rounded-[1.75rem] shadow-xl shadow-black/10 ring-1 ring-black/5 dark:divide-y dark:divide-white/[0.06] dark:ring-white/10"
    >
      {cards.map((card) => (
        // Corners on the rows themselves, not just the list's clip: view-transition snapshots ignore
        // ancestor clipping, so the end rows would morph square and snap round when the animation ends.
        <Item
          key={card.id}
          id={card.id}
          sortable={!!onReorder}
          // Static list: the end rows' outer corners by position. Sortable: worked out live (see SortableItem).
          className={onReorder ? "min-w-0" : "min-w-0 first:[&>a]:rounded-t-[1.75rem] last:[&>a]:rounded-b-[1.75rem]"}
          rows={cards.length}
        >
          <ListRow card={card} />
        </Item>
      ))}
    </ul>
  ) : (
    <ul
      className={cn(
        "grid gap-2.5 sm:gap-4",
        // Two columns on phones (compact tiles), one only on very narrow screens, three on desktop.
        "grid-cols-1 min-[340px]:grid-cols-2 lg:grid-cols-3",
      )}
    >
      {cards.map((card) => (
        <Item key={card.id} id={card.id} sortable={!!onReorder} className="min-w-0">
          {layout === "centered" && <CenteredTile card={card} />}
          {layout === "card" && <RealCardTile card={card} />}
        </Item>
      ))}
    </ul>
  );
  if (!onReorder) return grid;
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={onDragStart}
      onDragCancel={settle}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={cards.map((c) => c.id)} strategy={list ? verticalListSortingStrategy : rectSortingStrategy}>
        {grid}
      </SortableContext>
    </DndContext>
  );
}

function Item({
  id,
  sortable,
  className,
  rows,
  children,
}: {
  id: string;
  sortable: boolean;
  className: string;
  /** List layout: how many rows, so a sortable row can round its corners from where it shows now. */
  rows?: number;
  children: React.ReactNode;
}) {
  if (!sortable) return <li className={className}>{children}</li>;
  return (
    <SortableItem id={id} className={className} rows={rows}>
      {children}
    </SortableItem>
  );
}

function SortableItem({ id, className, rows, children }: { id: string; className: string; rows?: number; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, index, activeIndex, overIndex } = useSortable({ id });
  // List rows: where this row shows right now. While a row is dragged, the others shift a place towards where it
  // left; the row that slides into the top or bottom takes the list's rounded outer corners.
  let at = index;
  if (activeIndex >= 0 && overIndex >= 0 && !isDragging) {
    if (activeIndex < index && index <= overIndex) at = index - 1;
    else if (overIndex <= index && index < activeIndex) at = index + 1;
  }
  const ends =
    rows === undefined || isDragging
      ? null
      : cn(at === 0 && "[&>a]:rounded-t-[1.75rem]", at === rows - 1 && "[&>a]:rounded-b-[1.75rem]");
  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      // The link inside is what's focusable and announced; the item only carries the drag.
      tabIndex={-1}
      role="listitem"
      // Links and logos would start the browser's own drag (a URL/image ghost) instead of ours.
      onDragStartCapture={(e) => e.preventDefault()}
      className={cn(className, ends, "touch-manipulation", isDragging && "relative z-10 scale-[1.03] cursor-grabbing drop-shadow-2xl",
        // A lifted list row is a whole card of its own (all corners round); grid tiles keep their own shape.
        isDragging && rows !== undefined && "[&>a]:!rounded-[1.75rem]",
      )}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {children}
    </li>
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
/** Compact on phones (two columns), full size from sm up. */
const TILE_SHAPE = "h-28 sm:h-36 rounded-2xl";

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
      style={{ backgroundColor: card.color, color: cardForeground(card.color, card.textColor), ...vt.surface }}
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
      className={cn(TILE_SHAPE, "flex flex-col items-center justify-center gap-1.5 p-3 text-center sm:gap-2 sm:p-3.5")}
    >
      <CardLogo card={card} className="size-11 text-xl sm:size-14 sm:text-2xl" style={vt.logo} />
      <div className="w-full min-w-0">
        <p
          className="mx-auto w-fit max-w-full truncate text-[15px] leading-tight font-extrabold tracking-tight sm:text-lg"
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
const GLANCE = ["Balance", "Points", "Tier", "Stamps"];

/** Looks like a physical loyalty card: logo + name, glanceable details, and a barcode strip. */
function RealCardTile({ card }: { card: Card }) {
  const vt = useTileTransition(card.id);
  const expiry = expiryStatus(card.expiresOn);
  const alert = expiry && expiry.state !== "ok" ? expiry : null;
  // At most two chips on one line (expiry warning first), so the tile never grows past its fixed height.
  const chips = card.fields.filter((f) => !f.secret && f.value && GLANCE.includes(f.label)).slice(0, alert ? 1 : 2);
  const is2d = !!card.barcodeFormat && BARCODE_2D.has(card.barcodeFormat);
  return (
    <TileLink card={card} className={cn(TILE_SHAPE, "flex flex-col gap-1.5 overflow-hidden p-3 sm:gap-2 sm:p-3.5")}>
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <CardLogo card={card} className="size-8 text-base sm:size-10 sm:text-lg" style={vt.logo} />
        <div className="min-w-0">
          <p
            className="w-fit max-w-full truncate text-[15px] leading-tight font-extrabold tracking-tight sm:text-lg"
            style={vt.name}
          >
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
            <span className="inline-flex min-w-0 shrink-0 items-center gap-1 rounded-full bg-black/25 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-white max-sm:px-2">
              <CalendarClock className="size-3 shrink-0" />
              <span className="sm:hidden">{alert.short}</span>
              <span className="max-sm:hidden">{alert.label}</span>
            </span>
          )}
          {chips.map((f) => {
            // On compact (phone) tiles the label becomes an icon, so the value fits.
            const Icon = fieldIcon(f.label);
            return (
              <span
                key={f.label}
                title={f.label}
                className="inline-flex min-w-0 items-center gap-1 rounded-full bg-current/15 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap max-sm:px-2"
              >
                {Icon && <Icon className="size-3 shrink-0 opacity-80 sm:hidden" aria-label={f.label} />}
                <span className={cn("opacity-70", Icon && "max-sm:hidden")}>{f.label}</span>
                <span className="truncate">{f.value}</span>
              </span>
            );
          })}
        </div>
      )}

      {/* Masked number + barcode preview drawn in the tile's text colour, see-through on the card colour.
          Preview only; the open card shows the scannable one. */}
      <div className="mt-auto flex items-end justify-between gap-2 sm:gap-4">
        <span className="truncate font-mono text-[11px] font-bold tracking-wide opacity-80 sm:text-xs sm:tracking-wider">
          {maskNumber(card.number)}
        </span>
        {card.barcodeFormat &&
          (is2d ? (
            <Barcode
              format={card.barcodeFormat}
              value={card.number}
              tint
              className="!mx-0 !size-7 shrink-0 opacity-40 sm:!size-8"
            />
          ) : (
            <Barcode
              format={card.barcodeFormat}
              value={card.number}
              tint
              stretch
              className="!h-6 !w-1/2 shrink-0 opacity-40 sm:!h-7 [&>svg]:!h-full"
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
      className="flex items-center gap-3 py-4 pr-5 pl-3 transition-[filter] outline-none hover:brightness-105 focus-visible:brightness-110 active:brightness-95"
      style={{ backgroundColor: card.color, color: cardForeground(card.color, card.textColor), ...vt.surface }}
    >
      {/* Every row's logo in the same slot (a 2:1 rectangle drawn smaller, to its width), so names line up. */}
      <div className="flex w-16 shrink-0 justify-center">
        <CardLogo card={card} style={vt.logo} rectClassName="h-8" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="w-fit max-w-full truncate text-lg leading-tight font-extrabold tracking-tight" style={vt.name}>
          {card.name}
        </p>
        <Subtitle card={card} number className="text-sm" />
      </div>
      <RowDetails card={card} />
    </Link>
  );
}

/**
 * A row's details at a glance (never secret ones): the usual ones (balance, points…) first, then any other short
 * value. One on small screens, up to three on wide ones.
 */
export function glanceFields(card: Pick<Card, "fields">, max: number) {
  const shown = card.fields.filter((f) => !f.secret && f.value.trim() && f.value.length <= 24);
  const rank = (label: string) => {
    const i = GLANCE.indexOf(label);
    return i < 0 ? GLANCE.length : i;
  };
  return [...shown].sort((a, b) => rank(a.label) - rank(b.label)).slice(0, max);
}

function RowDetails({ card }: { card: Card }) {
  const fields = glanceFields(card, 3);
  if (!fields.length) return null;
  return (
    <div className="ml-2 flex shrink-0 items-center gap-1.5">
      {fields.map((f, i) => {
        const Icon = fieldIcon(f.label);
        return (
          <span
            key={f.label}
            title={f.label}
            className={cn(
              "inline-flex max-w-44 items-center gap-1.5 rounded-full bg-current/15 px-3 py-1 text-sm font-bold whitespace-nowrap",
              i > 0 && "max-md:hidden",
              i > 1 && "max-lg:hidden",
            )}
          >
            {Icon && <Icon className="size-3.5 shrink-0 opacity-80" aria-label={f.label} />}
            <span className={cn("opacity-70", Icon && "max-sm:hidden")}>{f.label}</span>
            <span className="truncate">{f.value}</span>
          </span>
        );
      })}
    </div>
  );
}
