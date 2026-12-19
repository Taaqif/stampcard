import { cardForeground, BARCODE_LABELS, formatCardNumber, type Card } from "@stampcard/shared";
import { Archive, ArchiveRestore, ArrowLeft, Copy, Expand, Eye, Globe, Link2, Pencil, Tag, Share, Star, Home, Sun, UserPlus, Users } from "lucide-react";
import { CardSharingSheet } from "@/components/card-sharing";
import { CategoryPicker } from "@/components/category-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { copyText } from "@/lib/clipboard";
import { Barcode } from "@/components/barcode";
import { CardDetails } from "@/components/card-details";
import { CardLogo } from "@/components/card-logo";
import { FullPageSpinner } from "@/components/app-shell";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useCard, useUpdateCard } from "@/hooks/use-cards";
import { useSwipeToClose } from "@/hooks/use-swipe-close";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { api, errorMessage } from "@/lib/api";
import { cardTransition, cardViewFades, panelTransition, primeCardTransition, setActiveCard } from "@/lib/transitions";
import { cn } from "@/lib/utils";

/** Checkout view: big, high-contrast barcode on white, screen kept awake. */
export function CardViewPage() {
  const { id } = useParams();
  const { data: card, isPending, error } = useCard(id);
  const update = useUpdateCard(id!);
  const navigate = useNavigate();
  const location = useLocation();
  const barcodeRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [sharingOpen, setSharingOpen] = useState(false);
  useWakeLock(!!card);
  // Came from the wallet: pop back to it. Otherwise (deep link, after delete…): go home without growing history.
  const goBack = () =>
    (location.state as { fromWallet?: boolean } | null)?.fromWallet ? navigate(-1) : navigate("/", { replace: true, viewTransition: true });
  // Swipe down to close, like the app.
  useSwipeToClose(pageRef, goBack, !!card);

  useEffect(() => {
    if (id) void api(`/cards/${id}/used`, { method: "POST" }).catch(() => {});
  }, [id]);

  // Colour for the morphing box on the way back (incl. browser back / swipe).
  useEffect(() => {
    if (!card) return;
    primeCardTransition(card.color);
    setActiveCard(card.id); // so its wallet tile is the one named when we go back (deep links too)
  }, [card?.color]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isPending) return <FullPageSpinner />;
  if (error || !card) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="text-2xl font-black">Card not found.</p>
          <Button asChild className="mt-4">
            <Link to="/">Back to your cards</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Archiving puts the card away and goes back to the wallet; restoring just brings it back.
  const setArchived = (archived: boolean) =>
    update.mutate(
      { archived },
      {
        onSuccess: () => {
          toast.success(archived ? `${card.name} archived` : `${card.name} restored`);
          if (archived) navigate("/", { replace: true });
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  const fg = cardForeground(card.color, card.textColor);
  const vt = cardTransition(card.id);
  const copy = () => copyText(card.number, "Card number");
  // System share sheet where available (phones, Safari, Edge); elsewhere copy the same text.
  const share = async () => {
    const text = `${card.name}\n${formatCardNumber(card.number, card.barcodeFormat)}`;
    const data = { title: card.name, text };
    if (navigator.share && navigator.canShare?.(data) !== false) {
      try {
        await navigator.share(data);
      } catch (e) {
        if ((e as Error).name !== "AbortError") await copyText(text, "Card details");
      }
    } else await copyText(text, "Card details");
  };

  // Full-bleed, full-page card (best at the till); content sits in one centred column.
  return (
    <div ref={pageRef} className="flex min-h-dvh origin-top flex-col" style={{ backgroundColor: card.color, color: fg }}>
      {/* Coloured block the wallet tile morphs into (shared-element transition). */}
      <div style={{ backgroundColor: card.color, ...vt.surface }}>
        <header
          style={cardViewFades.controls}
          className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 pt-[max(2rem,calc(env(safe-area-inset-top)+1rem))] pb-4 sm:px-6"
        >
          <button
            onClick={goBack}
            className="grid size-11 place-items-center rounded-full bg-current/15 transition hover:bg-current/25"
            aria-label="Back"
          >
            <ArrowLeft className="size-5" style={{ color: fg }} strokeWidth={2.5} />
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => void share()}
              className="grid size-11 place-items-center rounded-full bg-current/15 transition hover:bg-current/25"
              aria-label="Share card"
            >
              <Share className="size-5" style={{ color: fg }} strokeWidth={2.5} />
            </button>
            <button
              onClick={() =>
                update.mutate({ favorite: !card.favorite }, { onError: (e) => toast.error(errorMessage(e)) })
              }
              className="grid size-11 place-items-center rounded-full bg-current/15 transition hover:bg-current/25"
              aria-label={card.favorite ? "Unfavourite" : "Favourite"}
              aria-pressed={card.favorite}
            >
              <Star className={cn("size-5", card.favorite && "fill-current")} style={{ color: fg }} strokeWidth={2.5} />
            </button>
            {card.isOwner && (
              <button
                onClick={() => setSharingOpen(true)}
                className="grid size-11 place-items-center rounded-full bg-current/15 transition hover:bg-current/25"
                aria-label="Sharing"
              >
                <UserPlus className="size-5" style={{ color: fg }} strokeWidth={2.5} />
              </button>
            )}
            {(card.isOwner || card.access === "contributor") && (
              <Link
                to={`/cards/${card.id}/edit`}
                state={{
                  fromCard: true,
                  cardFromWallet: !!(location.state as { fromWallet?: boolean } | null)?.fromWallet,
                }}
                className="grid size-11 place-items-center rounded-full bg-current/15 transition hover:bg-current/25"
                aria-label="Edit card"
              >
                <Pencil className="size-5" style={{ color: fg }} strokeWidth={2.5} />
              </Link>
            )}
          </div>
        </header>

        <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 pt-2 pb-8 sm:px-6">
          <CardLogo card={card} className="size-16 text-2xl" style={vt.logo} />
          <div className="min-w-0">
            <h1
              style={vt.name}
              className="line-clamp-2 w-fit max-w-full text-3xl leading-none font-black tracking-tighter break-words sm:text-4xl"
            >
              {card.name}
            </h1>
          </div>
        </div>
      </div>

      <div
        style={panelTransition}
        className="flex flex-1 flex-col rounded-t-[2rem] bg-white pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-neutral-950"
      >
        {/* Same container as <Page>: max-w-5xl with padding inside, so edges line up with the wallet. */}
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
          {card.archived && (
            <div className="-mt-2 mb-6 flex items-center gap-3 rounded-2xl bg-neutral-100 py-2.5 pr-2 pl-4">
              <Archive className="size-4 shrink-0 text-neutral-500" />
              <p className="flex-1 text-sm font-semibold text-neutral-600">Archived: hidden from your cards and widgets</p>
              <Button size="sm" className="rounded-full bg-neutral-950 font-bold text-white hover:bg-neutral-800" onClick={() => setArchived(false)}>
                Restore
              </Button>
            </div>
          )}
          {card.barcodeFormat ? (
            // Number lives inside the fullscreen element too, so cashiers can type it if the scan fails.
            <div ref={barcodeRef} className="flex flex-col items-center justify-center bg-white [&:fullscreen]:p-8">
              <Barcode
                format={card.barcodeFormat}
                value={card.number}
                // Page: compact (width set in <Barcode>). Fullscreen: as big as the screen allows.
                className="[&>svg]:max-h-[45vh] [:fullscreen>&]:!max-w-[min(90vw,60rem)] [:fullscreen>&]:[&>svg]:max-h-[70vh]"
              />
              <p className="mt-4 hidden text-center font-mono text-3xl font-bold tracking-wider [overflow-wrap:anywhere] text-neutral-950 [:fullscreen>&]:block">
                {formatCardNumber(card.number, card.barcodeFormat)}
              </p>
            </div>
          ) : (
            <p className="py-6 text-center text-sm font-semibold text-neutral-500">
              No barcode — show this number at the till
            </p>
          )}

          <button
            onClick={copy}
            className="group mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-2 hover:bg-neutral-100"
          >
            <span className="font-mono text-2xl font-bold tracking-wider [overflow-wrap:anywhere]">
              {formatCardNumber(card.number, card.barcodeFormat)}
            </span>
            <Copy className="size-4 shrink-0 text-neutral-400 group-hover:text-neutral-700" />
          </button>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
            {card.barcodeFormat && (
              <Button
                variant="outline"
                className="rounded-full border-neutral-200 bg-white font-bold text-neutral-900 hover:bg-neutral-100 dark:border-neutral-200 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100"
                onClick={() => void barcodeRef.current?.requestFullscreen?.().catch(() => {})}
              >
                <Expand /> Full screen
              </Button>
            )}
          </div>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs font-medium text-neutral-400">
            <Sun className="size-3.5" /> Turn your screen brightness up for scanners
          </p>
          <CardDetails card={card} />

          {card.notes && (
            <div className="mt-8 rounded-2xl bg-neutral-100 p-4">
              <p className="mb-1 text-xs font-extrabold tracking-widest text-neutral-500 uppercase">Notes</p>
              <p className="text-sm whitespace-pre-wrap">{card.notes}</p>
            </div>
          )}

          <div className="mt-8 flex flex-wrap items-center gap-2">
            <CategoryBadge card={card} onChange={(category) => update.mutate({ category }, { onError: (e) => toast.error(errorMessage(e)) })} />
            <SharingLine card={card} onOpen={() => setSharingOpen(true)} />
          </div>

          <Accordion type="single" collapsible className="mt-6 rounded-2xl border border-neutral-200 px-4">
            <AccordionItem value="info" className="border-none">
              <AccordionTrigger className="font-bold text-neutral-900 hover:no-underline">More info</AccordionTrigger>
              <AccordionContent>
                <dl className="divide-y divide-neutral-100 text-sm">
                  <InfoRow label="Barcode type">
                    {card.barcodeFormat ? BARCODE_LABELS[card.barcodeFormat] : "None (number only)"}
                  </InfoRow>
                  {card.website && (
                    <InfoRow label="Website">
                      <a
                        href={/^https?:\/\//i.test(card.website) ? card.website : `https://${card.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold underline-offset-4 hover:underline"
                      >
                        <Globe className="size-3.5" />
                        {card.website.replace(/^https?:\/\//i, "").replace(/\/$/, "")}
                      </a>
                    </InfoRow>
                  )}
                  <InfoRow label="Owner">{card.isOwner ? "You" : card.ownerName}</InfoRow>
                  <InfoRow label="Added">{formatDate(card.createdAt)}</InfoRow>
                  {card.lastUsedAt && <InfoRow label="Last used">{formatDate(card.lastUsedAt)}</InfoRow>}
                </dl>
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          <Button
            variant="ghost"
            className="mt-6 h-12 w-full rounded-2xl bg-neutral-100 font-bold text-neutral-900 hover:bg-neutral-200 hover:text-neutral-900"
            onClick={() => setArchived(!card.archived)}
          >
            {card.archived ? <ArchiveRestore /> : <Archive />}
            {card.archived ? "Restore card" : "Archive card"}
          </Button>
        </div>
      </div>
      {card.isOwner && <CardSharingSheet card={card} open={sharingOpen} onOpenChange={setSharingOpen} />}
    </div>
  );
}

const badge = "inline-flex max-w-full items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1.5 text-sm font-semibold text-neutral-700";

/**
 * Who else has the card, as badges above More info. Yours: where it's shared (tap to change). Someone
 * else's: who shared it, what you can do, and through which household.
 */
function SharingLine({ card, onOpen }: { card: Card; onOpen: () => void }) {
  const households = card.households ?? [];
  if (card.isOwner) {
    const people = card.peopleCount ?? 0;
    const links = card.linkCount ?? 0;
    if (!households.length && !people && !links) return null;
    return (
      <>
        {households.map((h) => (
          <button key={h.id} onClick={onOpen} className={cn(badge, "transition hover:bg-neutral-200")}>
            <Home className="size-4 shrink-0 text-neutral-500" /> <span className="truncate">{h.name}</span>
          </button>
        ))}
        {people > 0 && (
          <button onClick={onOpen} className={cn(badge, "transition hover:bg-neutral-200")}>
            <Users className="size-4 shrink-0 text-neutral-500" /> {people} {people === 1 ? "person" : "people"}
          </button>
        )}
        {links > 0 && (
          <button onClick={onOpen} className={cn(badge, "transition hover:bg-neutral-200")}>
            <Link2 className="size-4 shrink-0 text-neutral-500" /> {links} public link{links === 1 ? "" : "s"}
          </button>
        )}
      </>
    );
  }
  return (
    <>
      <span className={badge}>
        <Users className="size-4 shrink-0 text-neutral-500" /> <span className="truncate">Shared by {card.ownerName}</span>
      </span>
      <span className={badge}>
        {card.access === "contributor" ? <Pencil className="size-4 text-neutral-500" /> : <Eye className="size-4 text-neutral-500" />}
        {card.access === "contributor" ? "You can edit" : "View only"}
      </span>
      {households.map((h) => (
        <span key={h.id} className={badge}>
          <Home className="size-4 shrink-0 text-neutral-500" /> <span className="truncate">{h.name}</span>
        </span>
      ))}
    </>
  );
}

/** The card's category (the viewer's own, like a favourite): a badge that opens the picker. Anyone can set it. */
function CategoryBadge({ card, onChange }: { card: Card; onChange: (category: string | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={cn(badge, "transition hover:bg-neutral-200", !card.category && "text-neutral-500")}>
        <Tag className="size-4 shrink-0 text-neutral-500" /> <span className="truncate">{card.category ?? "Add category"}</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 space-y-3">
        <p className="text-sm font-bold">Category</p>
        <CategoryPicker
          value={card.category ?? null}
          onChange={(v) => {
            onChange(v);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-neutral-500">{label}</dt>
      <dd className="text-right font-semibold text-neutral-900">{children}</dd>
    </div>
  );
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
