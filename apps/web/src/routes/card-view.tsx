import { BARCODE_LABELS, formatCardNumber, guessBarcodeFormat } from "@stampcard/shared";
import { ArrowLeft, Copy, Expand, Globe, Pencil, Share, Star, Sun, Users } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { copyText } from "@/lib/clipboard";
import { Barcode, RETAIL } from "@/components/barcode";
import { CardDetails } from "@/components/card-details";
import { CardLogo } from "@/components/card-logo";
import { FullPageSpinner } from "@/components/app-shell";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useCard, useUpdateCard } from "@/hooks/use-cards";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { api, errorMessage } from "@/lib/api";
import { readableOn } from "@/lib/color";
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
  useWakeLock(!!card);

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
            <Link to="/">Back to wallet</Link>
          </Button>
        </div>
      </div>
    );
  }

  const fg = readableOn(card.color);
  const vt = cardTransition(card.id);
  // EAN/UPC print their digits under the bars, so the big number below would just repeat them. (Only when the
  // number is valid for the type: otherwise the barcode can't draw and the number is the fallback.)
  const digitsInBarcode =
    !!card.barcodeFormat && RETAIL.has(card.barcodeFormat) && guessBarcodeFormat(card.number) === card.barcodeFormat;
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
    <div className="flex min-h-dvh flex-col" style={{ backgroundColor: card.color, color: fg }}>
      {/* Coloured block the wallet tile morphs into (shared-element transition). */}
      <div style={{ backgroundColor: card.color, ...vt.surface }}>
        <header
          style={cardViewFades.controls}
          className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 pt-[max(2rem,calc(env(safe-area-inset-top)+1rem))] pb-4 sm:px-6"
        >
          <button
            onClick={() =>
              // Came from the wallet: pop back to it. Otherwise (deep link, after delete…): go home without growing history.
              (location.state as { fromWallet?: boolean } | null)?.fromWallet
                ? navigate(-1)
                : navigate("/", { replace: true, viewTransition: true })
            }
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
            {!card.isOwner && (
              <p style={cardViewFades.meta} className="flex items-center gap-1.5 text-sm font-semibold opacity-75">
                <Users className="size-4" /> Shared by {card.ownerName}
              </p>
            )}
          </div>
        </div>
      </div>

      <div
        style={panelTransition}
        className="flex flex-1 flex-col rounded-t-[2rem] bg-white pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-neutral-950"
      >
        {/* Same container as <Page>: max-w-5xl with padding inside, so edges line up with the wallet. */}
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6">
          {card.barcodeFormat ? (
            // Number lives inside the fullscreen element too, so cashiers can type it if the scan fails.
            <div ref={barcodeRef} className="flex flex-col items-center justify-center bg-white [&:fullscreen]:p-8">
              <Barcode
                format={card.barcodeFormat}
                value={card.number}
                retailText
                // Page: compact (width set in <Barcode>). Fullscreen: as big as the screen allows.
                className="[&>svg]:max-h-[45vh] [:fullscreen>&]:!max-w-[min(90vw,60rem)] [:fullscreen>&]:[&>svg]:max-h-[70vh]"
              />
              {!digitsInBarcode && (
                <p className="mt-4 hidden text-center font-mono text-3xl font-bold tracking-wider [overflow-wrap:anywhere] text-neutral-950 [:fullscreen>&]:block">
                  {formatCardNumber(card.number, card.barcodeFormat)}
                </p>
              )}
            </div>
          ) : (
            <p className="py-6 text-center text-sm font-semibold text-neutral-500">
              No barcode — show this number at the till
            </p>
          )}

          {!digitsInBarcode && (
            <button
              onClick={copy}
              className="group mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-2 hover:bg-neutral-100"
            >
              <span className="font-mono text-2xl font-bold tracking-wider [overflow-wrap:anywhere]">
                {formatCardNumber(card.number, card.barcodeFormat)}
              </span>
              <Copy className="size-4 shrink-0 text-neutral-400 group-hover:text-neutral-700" />
            </button>
          )}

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
            {digitsInBarcode && (
              <Button
                variant="outline"
                className="rounded-full border-neutral-200 bg-white font-bold text-neutral-900 hover:bg-neutral-100 dark:border-neutral-200 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-100"
                onClick={copy}
              >
                <Copy /> Copy number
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
                  {card.isOwner && (
                    <InfoRow label="Household">{card.sharedWithHousehold ? "Shared" : "Not shared"}</InfoRow>
                  )}
                  <InfoRow label="Added">{formatDate(card.createdAt)}</InfoRow>
                  {card.lastUsedAt && <InfoRow label="Last used">{formatDate(card.lastUsedAt)}</InfoRow>}
                </dl>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>
    </div>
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
