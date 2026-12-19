import { cardForeground, formatCardNumber, type PublicCard } from "@stampcard/shared";
import { useQuery } from "@tanstack/react-query";
import { Clock, Copy, Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useParams } from "react-router";
import { Barcode } from "@/components/barcode";
import { StampMark } from "@/components/brand";
import { LogoImage } from "@/components/card-logo";
import { untilText } from "@/components/sharing-ui";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { copyText } from "@/lib/clipboard";

/**
 * A card opened from a public link (/s/:token): no account, read-only, gone when the link expires. Fetched
 * straight from the server every time (never cached), so a revoked or expired link stops working at once.
 */
export function PublicCardPage() {
  const { token } = useParams();
  const { data, isPending, error } = useQuery({
    queryKey: ["public-card", token],
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const res = await fetch(`/api/public/links/${encodeURIComponent(token ?? "")}`, { cache: "no-store", credentials: "omit" });
      if (!res.ok) throw new Error("gone");
      return ((await res.json()) as { card: PublicCard }).card;
    },
  });
  useWakeLock(!!data);

  // Not for search engines, and no referrer to whatever is linked from here.
  useEffect(() => {
    const metas = [
      Object.assign(document.createElement("meta"), { name: "robots", content: "noindex, nofollow" }),
      Object.assign(document.createElement("meta"), { name: "referrer", content: "no-referrer" }),
    ];
    metas.forEach((m) => document.head.appendChild(m));
    return () => metas.forEach((m) => m.remove());
  }, []);

  useEffect(() => {
    if (data) document.title = `${data.name} · Stamp Card`;
  }, [data]);

  if (isPending) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="space-y-3">
          <StampMark className="mx-auto size-12" />
          <p className="text-2xl font-black tracking-tight">This link has expired.</p>
          <p className="text-muted-foreground">Or it was turned off. Ask the person who sent it for a new one.</p>
        </div>
      </div>
    );
  }

  const fg = cardForeground(data.color, data.textColor);
  const pretty = formatCardNumber(data.number, data.barcodeFormat);
  return (
    <div className="flex min-h-dvh flex-col" style={{ backgroundColor: data.color, color: fg }}>
      <div className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 pt-[max(2.5rem,calc(env(safe-area-inset-top)+1.5rem))] pb-8 sm:px-6">
        {data.logo && <LogoImage src={data.logo} shape={data.logoShape} className="size-16" />}
        <div className="min-w-0">
          <h1 className="line-clamp-2 text-3xl leading-none font-black tracking-tighter break-words sm:text-4xl">{data.name}</h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold opacity-75">
            <Clock className="size-4" /> Shared link · expires {untilText(data.linkExpiresAt)}
          </p>
        </div>
      </div>
      <div className="flex flex-1 flex-col rounded-t-[2rem] bg-white pt-8 pb-[max(2rem,env(safe-area-inset-bottom))] text-neutral-950">
        <div className="mx-auto w-full max-w-5xl space-y-6 px-4 sm:px-6">
          {data.barcodeFormat ? (
            <Barcode format={data.barcodeFormat} value={data.number} className="[&>svg]:max-h-[45vh]" />
          ) : (
            <p className="py-6 text-center text-sm font-semibold text-neutral-500">No barcode — show this number at the till</p>
          )}
          <button
            onClick={() => void copyText(data.number, "Card number")}
            className="group flex w-full items-center justify-center gap-2 rounded-xl py-2 hover:bg-neutral-100"
          >
            <span className="font-mono text-2xl font-bold tracking-wider [overflow-wrap:anywhere]">{pretty}</span>
            <Copy className="size-4 shrink-0 text-neutral-400 group-hover:text-neutral-700" />
          </button>
          {(data.fields.length > 0 || data.notes) && (
            <div className="mx-auto max-w-xl space-y-2">
              {data.fields.length > 0 && (
                <dl className="divide-y rounded-2xl border">
                  {data.fields.map((f) => (
                    <div key={f.label} className="flex justify-between gap-4 p-3">
                      <dt className="text-neutral-500">{f.label}</dt>
                      <dd className="text-right font-semibold break-all">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {data.notes && <p className="rounded-2xl bg-neutral-100 p-4 whitespace-pre-wrap">{data.notes}</p>}
            </div>
          )}
          <p className="flex items-center justify-center gap-2 pt-6 text-xs text-neutral-400">
            <StampMark className="size-4" /> Shared with Stamp Card
          </p>
        </div>
      </div>
    </div>
  );
}
