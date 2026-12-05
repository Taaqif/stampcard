import { BARCODE_LABELS } from "@stampcard/shared";
import { ArrowLeft, Copy, Expand, Pencil, Star, Sun, Users } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { Barcode } from "@/components/barcode";
import { CardLogo } from "@/components/card-logo";
import { FullPageSpinner } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { useCard, useUpdateCard } from "@/hooks/use-cards";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { api } from "@/lib/api";
import { readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";

/** Checkout view: big, high-contrast barcode on white, screen kept awake. */
export function CardViewPage() {
  const { id } = useParams();
  const { data: card, isPending, error } = useCard(id);
  const update = useUpdateCard(id!);
  const navigate = useNavigate();
  const barcodeRef = useRef<HTMLDivElement>(null);
  useWakeLock(!!card);

  useEffect(() => {
    if (id) void api(`/cards/${id}/used`, { method: "POST" }).catch(() => {});
  }, [id]);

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
  const copy = async () => {
    await navigator.clipboard.writeText(card.number);
    toast.success("Card number copied");
  };

  return (
    <div className="flex min-h-dvh flex-col" style={{ backgroundColor: card.color, color: fg }}>
      <header className="flex items-center justify-between p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <button
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
          className="grid size-11 place-items-center rounded-full bg-current/15 transition hover:bg-current/25"
          aria-label="Back"
        >
          <ArrowLeft className="size-5" style={{ color: fg }} strokeWidth={2.5} />
        </button>
        <div className="flex gap-2">
          <button
            onClick={() => update.mutate({ favorite: !card.favorite })}
            className="grid size-11 place-items-center rounded-full bg-current/15 transition hover:bg-current/25"
            aria-label={card.favorite ? "Unfavourite" : "Favourite"}
            aria-pressed={card.favorite}
          >
            <Star className={cn("size-5", card.favorite && "fill-current")} style={{ color: fg }} strokeWidth={2.5} />
          </button>
          {card.isOwner && (
            <Link
              to={`/cards/${card.id}/edit`}
              className="grid size-11 place-items-center rounded-full bg-current/15 transition hover:bg-current/25"
              aria-label="Edit card"
            >
              <Pencil className="size-5" style={{ color: fg }} strokeWidth={2.5} />
            </Link>
          )}
        </div>
      </header>

      <div className="flex items-center gap-4 px-6 pt-2 pb-8">
        <CardLogo card={card} className="size-16 text-2xl" />
        <div className="min-w-0">
          <h1 className="truncate text-3xl font-black tracking-tighter sm:text-4xl">{card.name}</h1>
          {!card.isOwner && (
            <p className="flex items-center gap-1.5 text-sm font-semibold opacity-75">
              <Users className="size-4" /> Shared by {card.ownerName}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col rounded-t-[2rem] bg-white px-6 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-neutral-950">
        <div className="mx-auto w-full max-w-lg">
          {card.barcodeFormat ? (
            <div ref={barcodeRef} className="grid place-items-center bg-white [&:fullscreen]:p-8">
              <Barcode format={card.barcodeFormat} value={card.number} className="[&>svg]:max-h-[45vh]" />
            </div>
          ) : (
            <p className="py-6 text-center text-sm font-semibold text-neutral-500">No barcode — show this number at the till</p>
          )}

          <button onClick={copy} className="group mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-2 hover:bg-neutral-100">
            <span className="font-mono text-2xl font-bold tracking-wider break-all">{card.number}</span>
            <Copy className="size-4 shrink-0 text-neutral-400 group-hover:text-neutral-700" />
          </button>
          {card.barcodeFormat && (
            <p className="mt-1 text-center text-xs font-bold tracking-widest text-neutral-400 uppercase">
              {BARCODE_LABELS[card.barcodeFormat]}
            </p>
          )}

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
            {card.barcodeFormat && (
              <Button
                variant="outline"
                className="rounded-full border-neutral-200 bg-white font-bold text-neutral-900 hover:bg-neutral-100"
                onClick={() => void barcodeRef.current?.requestFullscreen?.().catch(() => {})}
              >
                <Expand /> Full screen
              </Button>
            )}
          </div>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs font-medium text-neutral-400">
            <Sun className="size-3.5" /> Turn your screen brightness up for scanners
          </p>

          {card.notes && (
            <div className="mt-8 rounded-2xl bg-neutral-100 p-4">
              <p className="mb-1 text-xs font-extrabold tracking-widest text-neutral-500 uppercase">Notes</p>
              <p className="text-sm whitespace-pre-wrap">{card.notes}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
