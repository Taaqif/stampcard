import { BARCODE_FORMATS, BARCODE_LABELS, type BarcodeFormat, type Card, type CardInput } from "@stampcard/shared";
import { Check, ImagePlus, ScanLine, Trash2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CARD_COLORS, colorFor, readableOn } from "@/lib/color";
import { cn } from "@/lib/utils";
import { Barcode } from "./barcode";
import type { ScanResult } from "./scanner";

// zxing is heavy; only load it when the camera opens.
const Scanner = lazy(() => import("./scanner").then((m) => ({ default: m.Scanner })));

const NONE = "NONE";

export type CardFormValues = CardInput & { logo: { file: File | null; preview: string | null; changed: boolean } };

type Props = {
  initial?: Card;
  canShare: boolean;
  submitLabel: string;
  submitting: boolean;
  startWithScanner?: boolean;
  onSubmit: (values: CardFormValues) => void;
};

export function CardForm({ initial, canShare, submitLabel, submitting, startWithScanner, onSubmit }: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [number, setNumber] = useState(initial?.number ?? "");
  const [format, setFormat] = useState<BarcodeFormat | null>(initial ? initial.barcodeFormat : "CODE_128");
  const [color, setColor] = useState(initial?.color ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [shared, setShared] = useState(initial?.sharedWithHousehold ?? false);
  const [scanning, setScanning] = useState(!!startWithScanner);
  const [logo, setLogo] = useState<CardFormValues["logo"]>({
    file: null,
    preview: initial?.hasLogo ? `/api/cards/${initial.id}/logo?v=${encodeURIComponent(initial.updatedAt)}` : null,
    changed: false,
  });

  useEffect(() => () => void (logo.preview?.startsWith("blob:") && URL.revokeObjectURL(logo.preview)), [logo.preview]);

  const effectiveColor = color || (name ? colorFor(name) : "#0a0a0a");
  const fg = readableOn(effectiveColor);

  const onScan = useCallback((r: ScanResult) => {
    setNumber(r.value);
    if (r.format) setFormat(r.format);
    setScanning(false);
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit({
      name,
      number,
      barcodeFormat: format,
      color: effectiveColor,
      notes,
      favorite: initial?.favorite ?? false,
      sharedWithHousehold: shared,
      logo,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {scanning && (
        <Suspense fallback={<div className="fixed inset-0 z-50 bg-black" />}>
          <Scanner onResult={onScan} onClose={() => setScanning(false)} />
        </Suspense>
      )}

      {/* Live preview */}
      <div className="overflow-hidden rounded-[1.75rem] shadow-xl shadow-black/10" style={{ backgroundColor: effectiveColor, color: fg }}>
        <div className="flex items-center gap-4 px-5 py-5">
          {logo.preview ? (
            <img src={logo.preview} alt="" className="size-14 rounded-full bg-white object-cover ring-2 ring-white/80" />
          ) : (
            <div className="grid size-14 place-items-center rounded-full border-2 text-2xl font-black" style={{ borderColor: fg }}>
              {name.trim().charAt(0).toUpperCase() || "?"}
            </div>
          )}
          <p className="truncate text-2xl font-black tracking-tight">{name || "Card name"}</p>
        </div>
        {number && format && (
          <div className="mx-4 mb-4 rounded-2xl bg-white p-4">
            <Barcode format={format} value={number} className="max-h-40 [&>svg]:max-h-36" />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="name">Store / programme</Label>
        <Input id="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Coffee Club" className="h-12 text-base" />
      </div>

      <div className="space-y-2">
        <Label htmlFor="number">Card number</Label>
        <div className="flex gap-2">
          <Input
            id="number"
            required
            maxLength={512}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="Type or scan"
            inputMode="text"
            autoComplete="off"
            className="h-12 font-mono text-base"
          />
          <Button type="button" size="lg" className="h-12 gap-2 px-4 font-bold" onClick={() => setScanning(true)}>
            <ScanLine className="size-5" /> Scan
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Barcode type</Label>
        <Select value={format ?? NONE} onValueChange={(v) => setFormat(v === NONE ? null : (v as BarcodeFormat))}>
          <SelectTrigger className="h-12 w-full text-base">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {BARCODE_FORMATS.map((f) => (
              <SelectItem key={f} value={f}>
                {BARCODE_LABELS[f]}
              </SelectItem>
            ))}
            <SelectItem value={NONE}>No barcode (number only)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label>Colour</Label>
        <div className="flex flex-wrap gap-2">
          {CARD_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Colour ${c}`}
              className={cn("grid size-10 place-items-center rounded-xl ring-offset-2 ring-offset-background transition active:scale-95", effectiveColor === c && "ring-2 ring-foreground")}
              style={{ backgroundColor: c, color: readableOn(c) }}
            >
              {effectiveColor === c && <Check className="size-5" strokeWidth={3} />}
            </button>
          ))}
          <label className="relative grid size-10 cursor-pointer place-items-center overflow-hidden rounded-xl border-2 border-dashed text-xs font-bold" title="Custom colour">
            <input type="color" value={effectiveColor} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
            #
          </label>
        </div>
      </div>

      <div className="space-y-2">
        <Label>Logo</Label>
        <div className="flex items-center gap-2">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-4 text-sm font-semibold hover:bg-accent">
            <ImagePlus className="size-4" /> {logo.preview ? "Replace" : "Upload"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const file = await shrinkImage(f);
                setLogo({ file, preview: URL.createObjectURL(file), changed: true });
              }}
            />
          </label>
          {logo.preview && (
            <Button type="button" variant="ghost" onClick={() => setLogo({ file: null, preview: null, changed: true })}>
              <Trash2 /> Remove
            </Button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="notes">Notes</Label>
        <Textarea id="notes" maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="PIN, membership level, expiry…" />
      </div>

      {canShare && (
        <label className="flex items-center justify-between gap-4 rounded-xl border p-4">
          <div>
            <p className="font-semibold">Share with household</p>
            <p className="text-sm text-muted-foreground">Everyone in your household can use this card.</p>
          </div>
          <Switch checked={shared} onCheckedChange={setShared} />
        </label>
      )}

      <Button type="submit" size="lg" disabled={submitting} className="h-14 w-full rounded-2xl text-base font-extrabold">
        {submitting ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}

/** Downscale logos client-side to keep the DB small (max 256px, PNG keeps transparency). */
async function shrinkImage(file: File, max = 256): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 200_000) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    return blob ? new File([blob], "logo.png", { type: "image/png" }) : file;
  } catch {
    return file;
  }
}
