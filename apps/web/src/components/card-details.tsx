import type { Card, CardField } from "@stampcard/shared";
import { CalendarClock, CalendarPlus, Check, Copy, Eye, EyeOff, Pencil, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useUpdateCard } from "@/hooks/use-cards";
import { copyText } from "@/lib/clipboard";
import { expiryStatus, parseDate, toIsoDate } from "@/lib/expiry";
import { fieldIcon } from "@/lib/field-icons";
import { cn } from "@/lib/utils";

/** Expiry + extra fields, shown on the white checkout panel above the notes. Owners can edit values in place. */
export function CardDetails({ card }: { card: Card }) {
  const status = expiryStatus(card.expiresOn);
  const update = useUpdateCard(card.id);
  if (!status && card.fields.length === 0) return null;

  const save = (patch: Parameters<typeof update.mutate>[0]) =>
    update.mutate(patch, { onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save") });
  const saveField = (index: number, value: string) =>
    save({ fields: card.fields.map((f, i) => (i === index ? { ...f, value } : f)) });

  return (
    <div className="mt-8 space-y-3">
      {status && (
        <div
          className={cn(
            "flex items-center gap-3 rounded-2xl p-4 font-bold",
            status.state === "expired" && "bg-red-100 text-red-800",
            status.state === "soon" && "bg-amber-100 text-amber-900",
            status.state === "ok" && "bg-neutral-100 text-neutral-900",
          )}
        >
          <CalendarClock className="size-5 shrink-0" />
          {status.label}
          {card.isOwner && (
            <ExpiryEdit value={card.expiresOn} onChange={(expiresOn) => save({ expiresOn })} className="ml-auto" />
          )}
        </div>
      )}
      {card.fields.length > 0 && (
        <dl className="divide-y divide-neutral-200 rounded-2xl bg-neutral-100 px-4">
          {card.fields.map((f, i) => (
            <FieldRow
              key={`${i}-${f.label}`}
              field={f}
              onSave={card.isOwner ? (value) => saveField(i, value) : undefined}
            />
          ))}
        </dl>
      )}
    </div>
  );
}

function FieldIcon({ label }: { label: string }) {
  const Icon = fieldIcon(label);
  return Icon ? <Icon className="size-4 shrink-0" aria-hidden /> : null;
}

const iconBtn =
  "grid size-8 shrink-0 place-items-center rounded-lg text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900";

function FieldRow({ field, onSave }: { field: CardField; onSave?: (value: string) => void }) {
  const { label, value, secret } = field;
  const [shown, setShown] = useState(!secret);
  const [draft, setDraft] = useState<string | null>(null); // non-null = editing

  const commit = () => {
    if (draft === null) return;
    const next = draft.trim();
    if (next !== value) onSave?.(next);
    setDraft(null);
  };

  const eye = secret && (
    <button
      type="button"
      onClick={() => setShown((v) => !v)}
      aria-label={shown ? `Hide ${label}` : `Show ${label}`}
      className={iconBtn}
    >
      {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  );

  if (draft !== null) {
    return (
      <form
        className="py-3"
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        <label htmlFor={`field-${label}`} className="flex items-center gap-2 text-sm font-semibold text-neutral-500">
          <FieldIcon label={label} />
          {label}
        </label>
        <div className="mt-1.5 flex items-center gap-1">
          <input
            id={`field-${label}`}
            autoFocus
            value={draft}
            maxLength={500}
            autoComplete="off"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
            className={cn(
              "h-9 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 font-bold text-neutral-950 outline-none focus:border-neutral-900",
              secret && "font-mono tracking-wider",
              secret && !shown && "[-webkit-text-security:disc]",
            )}
          />
          {eye}
          <button type="submit" aria-label={`Save ${label}`} className={cn(iconBtn, "text-neutral-900")}>
            <Check className="size-4" strokeWidth={3} />
          </button>
          <button type="button" onClick={() => setDraft(null)} aria-label="Cancel" className={iconBtn}>
            <X className="size-4" />
          </button>
        </div>
      </form>
    );
  }

  // Label (with its icon) on one line, the value under it: long values get the full width, and every row reads
  // the same way however long its label is.
  return (
    <div className="py-3">
      <dt className="flex items-center gap-2 text-sm font-semibold text-neutral-500">
        <FieldIcon label={label} />
        {label}
      </dt>
      <dd className="mt-0.5 flex min-w-0 items-center gap-1">
        <span
          className={cn(
            "min-w-0 flex-1 break-words text-lg font-bold leading-snug text-neutral-950",
            secret && "font-mono tracking-wider",
          )}
        >
          {!value ? (
            <span className="font-medium text-neutral-400">—</span>
          ) : shown ? (
            value
          ) : (
            "•".repeat(Math.min(Math.max(value.length, 4), 8))
          )}
        </span>
        {value && eye}
        {value && (
          <button
            type="button"
            onClick={() => void copyText(value, label)}
            aria-label={`Copy ${label}`}
            className={iconBtn}
          >
            <Copy className="size-4" />
          </button>
        )}
        {onSave && (
          <button type="button" onClick={() => setDraft(value)} aria-label={`Edit ${label}`} className={iconBtn}>
            <Pencil className="size-4" />
          </button>
        )}
      </dd>
    </div>
  );
}

/** Pencil → calendar popover; picking a day saves straight away. */
function ExpiryEdit({
  value,
  onChange,
  className,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const thisYear = new Date().getFullYear();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={value ? "Change expiry date" : "Add expiry date"}
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-lg opacity-70 hover:bg-black/10 hover:opacity-100",
            className,
          )}
        >
          {value ? <Pencil className="size-4" /> : <CalendarPlus className="size-4" />}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="end">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          selected={value ? parseDate(value) : undefined}
          defaultMonth={value ? parseDate(value) : undefined}
          startMonth={new Date(thisYear - 10, 0)}
          endMonth={new Date(thisYear + 20, 11)}
          onSelect={(d) => {
            if (d) onChange(toIsoDate(d));
            setOpen(false);
          }}
        />
        {value && (
          <div className="border-t p-2">
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
              className="w-full rounded-md px-3 py-2 text-sm font-semibold text-destructive hover:bg-destructive/10"
            >
              Remove expiry
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
