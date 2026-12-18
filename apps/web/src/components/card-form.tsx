import {
  BARCODE_FORMATS,
  BARCODE_LABELS,
  guessBarcodeFormat,
  type BarcodeFormat,
  type Card,
  type CardInput,
  type LogoLookupResult,
  type LogoShape,
  guessLogoShape,
  LOGO_SHAPE_LABELS,
} from "@stampcard/shared";
import { Check, Crop, Globe, ImagePlus, Loader2, ScanLine, Sparkles, Trash2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useServerInfo } from "@/hooks/use-auth";
import { api, errorMessage } from "@/lib/api";
import { CARD_COLORS, colorFor, dominantColor, isUsableCardColor, readableOn, similarColor } from "@/lib/color";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Barcode } from "./barcode";
import { knownLogoRatio, LogoImage } from "./card-logo";
import { LogoCropper } from "./logo-cropper";
import { ColorPicker } from "./color-picker";
import { FieldsEditor, toEditable, type EditableField } from "./fields-editor";
import type { ScanResult } from "./scanner";

// zxing is heavy; only load it when the camera opens.
const Scanner = lazy(() => import("./scanner").then((m) => ({ default: m.Scanner })));

const NONE = "NONE";

// Archiving is the card screen's own action, never part of saving the form.
export type CardFormValues = Omit<CardInput, "archived"> & { logo: { file: File | null; preview: string | null; changed: boolean } };

type Props = {
  initial?: Card;
  canShare: boolean;
  submitLabel: string;
  submitting: boolean;
  startWithScanner?: boolean;
  onSubmit: (values: CardFormValues) => void;
};

/** The form's id: a Save button outside it (the page header) submits it with form={CARD_FORM_ID}. */
export const CARD_FORM_ID = "card-form";

export function CardForm({ initial, canShare, submitLabel, submitting, startWithScanner, onSubmit }: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [number, setNumber] = useState(initial?.number ?? "");
  const [format, setFormat] = useState<BarcodeFormat | null>(initial ? initial.barcodeFormat : "CODE_128");
  // Auto-pick the format from a typed number until the user (or the scanner) chooses one.
  // Keep auto-detecting from the number until the type is deliberate: picked by hand, read by the scanner,
  // or (editing) saved as something detection wouldn't have chosen, e.g. a QR code from a scan.
  const [formatChosen, setFormatChosen] = useState(
    !!initial && initial.barcodeFormat !== guessBarcodeFormat(initial.number),
  );
  /**
   * Where the current colour came from. Only "default"/"auto" colours get replaced automatically:
   * a name-based colour is picked once when the name field is left, a logo's brand colour can then
   * replace it, and anything the user picks (or an existing card's colour) is never overridden.
   */
  const [color, setColor] = useState(initial?.color ?? "#0a0a0a");
  const [colorSource, setColorSource] = useState<"default" | "auto" | "brand" | "user">(initial ? "user" : "default");
  /** Colours detected from the merchant (site theme colour, logo colour), offered as extra swatches. */
  const [brandColors, setBrandColors] = useState<string[]>([]);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [website, setWebsite] = useState(initial?.website ?? "");
  const [expiresOn, setExpiresOn] = useState<string | null>(initial?.expiresOn ?? null);
  const [showExpiry, setShowExpiry] = useState(!!initial?.expiresOn);
  const [fields, setFields] = useState<EditableField[]>(() => toEditable(initial?.fields ?? []));
  const [lookingUp, setLookingUp] = useState(false);
  /** Every logo the lookup found (best first), and which one is in use (null = own upload / none). */
  const [candidates, setCandidates] = useState<LogoLookupResult["candidates"]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<number | null>(null);
  const logoLookup = useServerInfo().data?.features.logoLookup ?? false;
  const [shared, setShared] = useState(initial?.sharedWithHousehold ?? false);
  const [scanning, setScanning] = useState(!!startWithScanner);
  const numberRef = useRef<HTMLInputElement>(null);
  const [logo, setLogo] = useState<CardFormValues["logo"]>({
    file: null,
    preview: initial?.hasLogo ? `/api/cards/${initial.id}/logo?v=${encodeURIComponent(initial.updatedAt)}` : null,
    changed: false,
  });

  useEffect(() => () => void (logo.preview?.startsWith("blob:") && URL.revokeObjectURL(logo.preview)), [logo.preview]);
  /** How the logo is framed: "auto" until the user picks one (the best guess is shown pre-selected). */
  const [logoShape, setLogoShape] = useState<LogoShape>(initial?.logoShape ?? "auto");
  /** The logo being cropped (the cropper is open while set). */
  const [cropping, setCropping] = useState<string | null>(null);
  const [logoRatio, setLogoRatio] = useState<number | undefined>(() => knownLogoRatio(logo.preview));

  const effectiveColor = color;

  function suggestBrandColors(found: (string | null | undefined)[]) {
    const usable = found.filter((c): c is string => !!c && isUsableCardColor(c)).map((c) => c.toLowerCase());
    if (!usable.length) return;
    setBrandColors((prev) => {
      const next = [...prev];
      for (const c of usable) if (!next.some((p) => similarColor(p, c))) next.push(c);
      return next;
    });
    if (colorSource === "default" || colorSource === "auto") {
      setColor(usable[0]!);
      setColorSource("brand");
    }
  }

  /** New logo (looked up or uploaded): offer its dominant colour, plus the site's theme colour if any. */
  async function applyLogo(file: File, themeColor?: string | null) {
    const preview = URL.createObjectURL(file);
    setLogo({ file, preview, changed: true });
    // A new logo gets a fresh best guess (a shape picked for the old one may not suit it).
    setLogoShape("auto");
    setLogoRatio(undefined);
    suggestBrandColors([themeColor, await dominantColor(preview)]);
  }

  // Editing a card that already has a logo: offer the logo's colour as a swatch (without applying it).
  useEffect(() => {
    if (!initial?.hasLogo) return;
    void dominantColor(`/api/cards/${initial.id}/logo?v=${encodeURIComponent(initial.updatedAt)}`).then(
      (c) => c && setBrandColors((prev) => (prev.some((p) => similarColor(p, c)) ? prev : [...prev, c])),
    );
  }, [initial?.hasLogo, initial?.id, initial?.updatedAt]);

  const pickColor = (c: string) => {
    setColor(c);
    setColorSource("user");
  };

  // Swatches: detected brand colours first, then the card's own custom colour, then presets.
  const swatches = [...brandColors];
  if (initial && !CARD_COLORS.includes(initial.color) && !swatches.some((s) => similarColor(s, initial.color))) {
    swatches.push(initial.color);
  }
  const presetSwatches = CARD_COLORS.filter((c) => !swatches.some((s) => s === c));

  const renderSwatch = (c: string, brand: boolean) => (
    <button
      key={c}
      type="button"
      onClick={() => pickColor(c)}
      aria-label={brand ? `Brand colour ${c}` : `Colour ${c}`}
      title={brand ? "From the logo / website" : undefined}
      className={cn(
        "relative grid size-10 place-items-center rounded-xl ring-offset-2 ring-offset-background transition active:scale-95",
        color === c && "ring-2 ring-foreground",
      )}
      style={{ backgroundColor: c, color: readableOn(c) }}
    >
      {color === c && <Check className="size-5" strokeWidth={3} />}
      {brand && (
        <Sparkles
          className="absolute -top-1.5 -right-1.5 size-4 rounded-full bg-background p-0.5 text-foreground"
          strokeWidth={2.5}
        />
      )}
    </button>
  );
  const fg = readableOn(effectiveColor);

  const onScan = useCallback((r: ScanResult) => {
    setNumber(r.value);
    if (r.format) {
      setFormat(r.format);
      setFormatChosen(true);
    }
    setScanning(false);
  }, []);

  const [logoUrl, setLogoUrl] = useState("");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  /** Download a logo from a direct image link (through our server: browsers can't read other sites' images). */
  async function logoFromUrl() {
    if (!logoUrl.trim() || fetchingUrl) return;
    setFetchingUrl(true);
    try {
      const c = await api<LogoLookupResult["candidates"][number]>("/logos/fetch", { method: "POST", body: { url: logoUrl } });
      const blob = await (await fetch(c.dataUrl)).blob();
      setSelectedCandidate(null);
      await applyLogo(await shrinkImage(new File([blob], "logo", { type: c.mime })));
      setLogoUrl("");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setFetchingUrl(false);
    }
  }

  async function chooseCandidate(list: LogoLookupResult["candidates"], index: number, themeColor?: string | null) {
    const c = list[index];
    if (!c) return;
    const blob = await (await fetch(c.dataUrl)).blob();
    const file = await shrinkImage(new File([blob], "logo", { type: c.mime }));
    setSelectedCandidate(index);
    await applyLogo(file, themeColor);
  }

  /** Ask our server to read the merchant's site for logos (and brand colour). */
  async function findLogo(opts: { quiet?: boolean } = {}) {
    if (!website.trim() || lookingUp) return;
    setLookingUp(true);
    try {
      const result = await api<LogoLookupResult>("/logos/lookup", { method: "POST", body: { website } });
      setCandidates(result.candidates);
      await chooseCandidate(result.candidates, 0, result.themeColor);
      if (!opts.quiet) {
        const n = result.candidates.length;
        toast.success(n > 1 ? `Found ${n} logos — pick the one you like` : "Logo found");
      }
    } catch (e) {
      if (!opts.quiet) toast.error(errorMessage(e));
    } finally {
      setLookingUp(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit({
      name,
      number,
      barcodeFormat: format,
      color: effectiveColor,
      notes,
      website,
      expiresOn,
      // Drop empty rows; a value without a label still gets saved under a generic label.
      fields: fields
        .filter((f) => f.value.trim())
        .map(({ label, value, secret }) => ({ label: label.trim() || "Detail", value: value.trim(), secret })),
      logoShape,
      favorite: initial?.favorite ?? false,
      sharedWithHousehold: shared,
      logo,
    });
  }

  return (
    <form id={CARD_FORM_ID} onSubmit={submit} className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-10 lg:space-y-0">
      {scanning && (
        <Suspense fallback={<div className="fixed inset-0 z-50 bg-black" />}>
          <Scanner
            onResult={onScan}
            onClose={() => setScanning(false)}
            onManual={() => {
              setScanning(false);
              // Input is already mounted under the overlay; focusing inside the tap keeps the iOS keyboard opening.
              numberRef.current?.focus();
              numberRef.current?.scrollIntoView({ block: "center" });
            }}
          />
        </Suspense>
      )}

      {/* Live preview */}
      <div
        className="overflow-hidden rounded-[1.75rem] shadow-xl shadow-black/10 lg:sticky lg:top-24"
        style={{ backgroundColor: effectiveColor, color: fg }}
      >
        <div className="flex items-center gap-4 px-5 py-5">
          {logo.preview ? (
            <LogoImage src={logo.preview} shape={logoShape} className="size-14" onRatio={setLogoRatio} />
          ) : (
            <div
              className="grid size-14 place-items-center rounded-full border-2 text-2xl font-black"
              style={{ borderColor: fg }}
            >
              {name.trim().charAt(0).toUpperCase() || "?"}
            </div>
          )}
          <input
            id="name"
            aria-label="Card name"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              // Pick a colour once, after the name is entered — never while typing.
              if (colorSource === "default" && name.trim()) {
                setColor(colorFor(name));
                setColorSource("auto");
              }
            }}
            placeholder="Card name"
            className="min-w-0 flex-1 truncate rounded-lg bg-transparent text-2xl font-black tracking-tight outline-none placeholder:text-current placeholder:opacity-50 focus-visible:ring-2 focus-visible:ring-current/60"
          />
        </div>
        {number && (
          <div className="mx-4 mb-4 rounded-2xl bg-white p-4">
            {format && <Barcode format={format} value={number} className="max-h-40 [&>svg]:max-h-36" />}
            <p className="mt-3 text-center font-mono text-lg font-bold tracking-wider break-all text-neutral-950">
              {number}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="number">Card number</Label>
          <div className="flex gap-2">
            <Input
              ref={numberRef}
              id="number"
              required
              maxLength={512}
              value={number}
              onChange={(e) => {
                setNumber(e.target.value);
                if (!formatChosen) setFormat(guessBarcodeFormat(e.target.value));
              }}
              placeholder="Type the number on the card, or scan"
              inputMode="text"
              autoComplete="off"
              className="h-12 font-mono text-base"
            />
            <Button type="button" size="lg" className="h-12 gap-2 px-4 font-bold" onClick={() => setScanning(true)}>
              <ScanLine className="size-5" /> Scan
            </Button>
          </div>
          {number.trim() && (
            <p className="text-xs text-muted-foreground">
              {format ? BARCODE_LABELS[format] : "No barcode"}
              {formatChosen ? "" : " · detected from the number"} — change under Advanced
            </p>
          )}
        </div>

        {logoLookup && (
          <div className="space-y-2">
            <Label htmlFor="website">
              Website <span className="font-normal text-muted-foreground">· optional, finds the logo</span>
            </Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Globe className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  // Fill the logo automatically the first time, if there isn't one yet.
                  onBlur={() => !logo.preview && void findLogo({ quiet: true })}
                  placeholder="coffeeclub.com"
                  inputMode="url"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="h-12 pl-10 text-base"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-12 gap-2 px-4 font-bold"
                disabled={!website.trim() || lookingUp}
                onClick={() => void findLogo()}
              >
                {lookingUp ? <Loader2 className="size-5 animate-spin" /> : <Sparkles className="size-5" />} Find logo
              </Button>
            </div>
            {candidates.length > 0 && (
              <div className="pt-2">
                <p className="mb-2 text-xs font-semibold text-muted-foreground">
                  {candidates.length > 1 ? "Found on the website — tap to choose" : "Found on the website"}
                </p>
                <div className="flex flex-wrap gap-3">
                  {candidates.map((c, i) => (
                    <button
                      key={c.source + i}
                      type="button"
                      onClick={() => void chooseCandidate(candidates, i)}
                      aria-pressed={selectedCandidate === i}
                      aria-label={`Use logo ${i + 1} (${c.width}×${c.height})`}
                      title={c.source}
                      className={cn(
                        "group relative flex w-20 flex-col items-center gap-1.5 rounded-2xl border p-2 transition hover:bg-accent",
                        selectedCandidate === i && "border-foreground ring-2 ring-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "grid size-14 place-items-center overflow-hidden bg-white",
                          // Share images are rectangles; show them whole instead of cropped into a circle.
                          c.kind === "social" ? "rounded-lg" : "rounded-full",
                        )}
                      >
                        <img src={c.dataUrl} alt="" className="size-full object-contain" />
                      </span>
                      <span className="text-[11px] font-semibold text-muted-foreground tabular-nums">
                        {c.width}×{c.height}
                      </span>
                      {i === 0 && (
                        <span className="absolute -top-2 rounded-full bg-foreground px-1.5 py-0.5 text-[10px] font-bold text-background">
                          Best
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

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
                  setSelectedCandidate(null);
                  await applyLogo(await shrinkImage(f));
                }}
              />
            </label>
            {logo.preview && (
              <Button type="button" variant="outline" onClick={() => setCropping(logo.preview)}>
                <Crop /> Crop
              </Button>
            )}
            {logo.preview && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setLogo({ file: null, preview: null, changed: true });
                  setSelectedCandidate(null);
                }}
              >
                <Trash2 /> Remove
              </Button>
            )}
          </div>
          {logo.preview && (
            <div role="radiogroup" aria-label="Logo shape" className="space-y-2 pt-2">
              <div className="grid grid-cols-3 gap-2">
                {(["circle", "rounded", "rect"] as const).map((sh) => {
                  const guess = guessLogoShape(logoRatio);
                  const on = logoShape === sh || (logoShape === "auto" && guess === sh);
                  return (
                    <button
                      key={sh}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setLogoShape(sh)}
                      className={cn(
                        "relative flex flex-col items-center gap-2 rounded-2xl border bg-card px-2 pt-3 pb-2 text-sm font-semibold transition-colors hover:bg-accent",
                        on && "border-2 border-foreground",
                      )}
                    >
                      {guess === sh && (
                        <span className="absolute -top-2.5 rounded-full bg-foreground px-2 py-0.5 text-[10px] font-bold text-background">
                          Best guess
                        </span>
                      )}
                      <span className="grid h-14 w-full place-items-center rounded-xl" style={{ backgroundColor: effectiveColor }}>
                        <LogoImage src={logo.preview!} shape={sh} className="size-9" />
                      </span>
                      {LOGO_SHAPE_LABELS[sh]}
                    </button>
                  );
                })}
              </div>
              <p className="text-sm text-muted-foreground">
                {logoShape === "auto" ? "Our best guess is selected. Pick a shape to choose it." : "Shown this way in the app, on the web and in widgets."}
              </p>
            </div>
          )}
          {logoLookup && (
            <div className="flex gap-2">
              <Input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void logoFromUrl();
                  }
                }}
                placeholder="…or paste an image link"
                inputMode="url"
                autoCapitalize="none"
                aria-label="Logo image link"
              />
              <Button type="button" variant="outline" disabled={!logoUrl.trim() || fetchingUrl} onClick={() => void logoFromUrl()}>
                {fetchingUrl ? <Loader2 className="animate-spin" /> : "Download"}
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <Label>Colour</Label>
          <div className="flex flex-wrap gap-2">
            {swatches.map((c, i) => renderSwatch(c, i < brandColors.length))}
            {swatches.length > 0 && <span className="mx-1 w-px self-stretch bg-border" aria-hidden />}
            {presetSwatches.map((c) => renderSwatch(c, false))}
            <ColorPicker
              value={color}
              onChange={pickColor}
              active={![...swatches, ...presetSwatches].includes(color)}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Details</Label>
          <FieldsEditor
            fields={fields}
            onFieldsChange={setFields}
            expiresOn={expiresOn}
            onExpiresOnChange={setExpiresOn}
            showExpiry={showExpiry}
            onShowExpiryChange={setShowExpiry}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="notes">Notes</Label>
          <Textarea
            id="notes"
            maxLength={4000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Anything else worth remembering"
          />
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

        <Accordion type="single" collapsible className="rounded-xl border px-4">
          <AccordionItem value="advanced" className="border-none">
            <AccordionTrigger className="font-semibold hover:no-underline">Advanced</AccordionTrigger>
            <AccordionContent className="space-y-2 pt-1">
              <Label>Barcode type</Label>
              <Select
                value={format ?? NONE}
                onValueChange={(v) => {
                  setFormat(v === NONE ? null : (v as BarcodeFormat));
                  setFormatChosen(true);
                }}
              >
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
              <p className="text-xs text-muted-foreground">
                Picked automatically from a scan or the number you type. Change it only if the till can't read the
                barcode.
              </p>
            </AccordionContent>
          </AccordionItem>
        </Accordion>

        <Button
          type="submit"
          size="lg"
          disabled={submitting}
          className="h-14 w-full rounded-2xl text-base font-extrabold"
        >
          {submitting ? "Saving…" : submitLabel}
        </Button>
      </div>
      <LogoCropper
        src={cropping}
        onCancel={() => setCropping(null)}
        onDone={(file) => {
          setCropping(null);
          // Same logo, new framing: the shape picked stays; the best guess follows the new proportions.
          setLogo({ file, preview: URL.createObjectURL(file), changed: true });
          setLogoRatio(undefined);
        }}
      />
    </form>
  );
}

/**
 * Downscale logos client-side to keep the DB small: at most 640px on the long side and 384 on the short one (same as
 * the phone; wide wordmarks keep their detail), PNG to keep transparency.
 */
async function shrinkImage(file: File, long = 640, short = 384): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, long / Math.max(bmp.width, bmp.height), short / Math.min(bmp.width, bmp.height));
    // ICO always converts to PNG so every client (incl. native apps) can display it.
    if (scale === 1 && file.size < 200_000 && !file.type.includes("icon")) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    return blob ? new File([blob], "logo.png", { type: "image/png" }) : file;
  } catch {
    return file;
  }
}
