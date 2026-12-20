import { Copy, RotateCcw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { CardWidget, FavouritesWidget, SELECT, WIDGET_STYLE, type SampleCard, type WidgetStyle } from "virtual:mobile-widgets";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";
import { cn } from "@/lib/utils";
import { WidgetClickContext } from "@/widget-lab/android-widget-shim";

/**
 * Dev-only widget lab (/widget-lab): renders the mobile app's real Android widget code
 * (apps/mobile/src/widgets/android/widgets.tsx) with web stand-ins for the widget primitives, at home-screen
 * sizes. Tune WIDGET_STYLE here, "Copy settings", and paste the values into that file.
 */

/** A sample logo: square by default, or `w` wide (a wordmark) on a 96-high canvas. */
const logo = (bg: string, fg: string, text: string, size = 30, w = 96) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 96"><rect width="${w}" height="96" fill="${bg}"/><text x="${w / 2}" y="${48 + size * 0.36}" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="${size}" text-anchor="middle" fill="${fg}">${text}</text></svg>`,
  )}`;

const CARDS: SampleCard[] = [
  { id: "1", name: "Bean & Bloom", number: "BB-20417733", barcodeFormat: "QR_CODE", color: "#6f4e37", logoUri: logo("#6f4e37", "#f5e6d3", "B&amp;B", 34), favorite: true },
  { id: "2", name: "Fresh Market", number: "9310072004126", barcodeFormat: "EAN_13", color: "#1f8a4c", logoUri: logo("#ffffff", "#1f8a4c", "FM", 40), favorite: true },
  { id: "3", name: "Velo Gym", number: "VG00451278", barcodeFormat: "CODE_128", color: "#e11d48", logoUri: logo("#ffffff", "#e11d48", "VELO GYM", 34, 260), favorite: true },
  { id: "4", name: "Northside Library", number: "21987000345612", barcodeFormat: "CODABAR", color: "#1e3a8a", logoUri: logo("#1e3a8a", "#ffffff", "NL", 40), favorite: true },
  { id: "5", name: "Petal Pharmacy", number: "PP-88120", barcodeFormat: "CODE_128", color: "#f9a8d4", logoUri: logo("#ffffff", "#be185d", "Petal", 40, 150), favorite: true },
  { id: "6", name: "Fuel Stop Rewards", number: "6008123456789012", barcodeFormat: "PDF_417", color: "#facc15", logoUri: logo("#facc15", "#111111", "FS", 40), favorite: false },
  { id: "7", name: "Paper & Ink", number: "PI4471", barcodeFormat: "AZTEC", color: "#0f766e", logoUri: null, favorite: false },
  { id: "8", name: "No Barcode Club", number: "MEMBER 1042", barcodeFormat: null, color: "#171717", logoUri: null, favorite: false },
];

const ENUMS: Partial<Record<keyof typeof WIDGET_STYLE, string[]>> = {
  background: ["card", "dark", "light"],
  colour: ["bleed", "frame", "background"],
  selected: ["fill", "outline"],
  list: ["names", "logos"],
  columns: ["auto", "1", "2", "3", "4"],
  wordmarks: ["fill", "beside"],
  cardBackground: ["same", "card", "dark", "light"],
  cardLabel: ["below", "above", "none"],
  cardLabelAlign: ["left", "center"],
  cardStamp: ["panel", "label", "none"],
  cardStampCorner: ["top-right", "top-left", "bottom-right", "bottom-left"],
};
const RANGES: Record<string, [number, number, number]> = {
  radius: [0, 40, 0.5],
  frameWidth: [0, 16, 1],
  bleedRadius: [0, 40, 0.5],
  bleedTopRadius: [0, 40, 0.5],
  bleedPanelTopRadius: [0, 40, 1],
  bleedPanelBottomRadius: [0, 40, 1],
  pad: [4, 24, 1],
  gap: [0, 20, 1],
  bottomPad: [0, 40, 1],
  maxCards: [1, 999, 1],
  panelRadius: [0, 32, 1],
  threeColumnsWidth: [200, 400, 10],
  fourColumnsWidth: [250, 500, 10],
  minTileWidth: [40, 100, 2],
  headerHeight: [20, 48, 1],
  headerLogoSize: [14, 36, 1],
  headerNameSize: [11, 22, 1],
  headerPadX: [0, 16, 1],
  logoMaxRatio: [1, 4, 0.1],
  wordmarkRatio: [1.2, 4, 0.1],
  wordmarkInset: [0, 12, 1],
  maxRows: [1, 8, 1],
  rowHeight: [28, 56, 1],
  rowGap: [0, 14, 1],
  rowRadius: [0, 99, 1],
  logoSlot: [24, 64, 1],
  logoSize: [14, 40, 1],
  stampSize: [10, 40, 1],
  stampInset: [0, 20, 1],
  cardStampInset: [0, 20, 1],
  cardRadius: [0, 40, 0.5],
  cardPad: [0, 24, 1],
  cardPanelRadius: [0, 32, 0.5],
  cardNameSize: [10, 24, 1],
  cardLabelPadX: [0, 24, 1],
  cardLabelGap: [0, 20, 1],
  cardLabelPadEdge: [0, 20, 1],
  cardLogoSize: [0, 40, 1],
};

/** Widget sizes in dp at common launcher cell sizes (roughly 85 × 85dp per cell). */
const SIZES = {
  wallet: [
    { label: "4 × 3", w: 340, h: 250 },
    { label: "4 × 4", w: 340, h: 340 },
    { label: "3 × 3", w: 250, h: 250 },
    { label: "4 × 2", w: 340, h: 170 },
  ],
  card: [
    { label: "3 × 2", w: 250, h: 170 },
    { label: "2 × 2", w: 170, h: 170 },
    { label: "4 × 2", w: 340, h: 170 },
  ],
};

const STORE = "stampcard-widget-lab";
function load(): WidgetStyle {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "{}") as WidgetStyle;
    // Keep only settings that still exist with the same type (options change as the widgets evolve).
    const keep = Object.entries(saved).filter(([k, v]) => k in WIDGET_STYLE && typeof v === typeof WIDGET_STYLE[k]);
    return { ...WIDGET_STYLE, ...Object.fromEntries(keep) };
  } catch {
    return { ...WIDGET_STYLE };
  }
}

/**
 * Capture mode (/widget-lab?capture=card|favourites): one widget alone, at its default home-screen size, with the
 * app's own style, on a transparent page. Screenshotted by apps/mobile/scripts/widget-previews.sh into the
 * Android widget picker's preview images.
 */
export const CAPTURE_SIZES = { card: { w: 250, h: 160 }, favourites: { w: 340, h: 260 } } as const;

function Capture({ which }: { which: keyof typeof CAPTURE_SIZES }) {
  const { w, h } = CAPTURE_SIZES[which];
  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
  }, []);
  const favs = CARDS.filter((c) => c.favorite);
  return (
    <WidgetClickContext.Provider value={() => {}}>
      <div style={{ width: w, height: h, display: "flex", flexDirection: "column" }}>
        {which === "card" ? (
          <CardWidget card={CARDS[0]!} width={w} height={h} dark style={WIDGET_STYLE} />
        ) : (
          <FavouritesWidget shown={favs[0]!} cards={favs} width={w} height={h} dark style={WIDGET_STYLE} />
        )}
      </div>
    </WidgetClickContext.Provider>
  );
}

export function WidgetLabPage() {
  const capture = new URLSearchParams(location.search).get("capture");
  if (capture === "card" || capture === "favourites") return <Capture which={capture} />;
  return <WidgetLab />;
}

function WidgetLab() {
  const [style, setStyle] = useState<WidgetStyle>(load);
  const [dark, setDark] = useState(true);
  const [favouritesOnly, setFavouritesOnly] = useState(true);
  const [shown, setShown] = useState<Record<string, string>>({});
  const [cardId, setCardId] = useState(CARDS[0]!.id);
  const [log, setLog] = useState<string | null>(null);
  useEffect(() => localStorage.setItem(STORE, JSON.stringify(style)), [style]);

  const list = favouritesOnly ? CARDS.filter((c) => c.favorite) : CARDS;
  const snippet = `export const WIDGET_STYLE = ${JSON.stringify(style, null, 2).replace(/"(\w+)":/g, "$1:")};`;

  const onClick = (widget: string) => (action: string, data?: Record<string, unknown>) => {
    if (action === SELECT && typeof data?.id === "string") setShown((s) => ({ ...s, [widget]: data.id as string }));
    else setLog(action === "OPEN_URI" ? `Opens ${String(data?.uri)}` : action === "OPEN_APP" ? "Opens the app" : action);
  };

  return (
    <div className="min-h-dvh bg-muted/40">
      <div className="mx-auto grid max-w-[1500px] gap-6 p-4 sm:p-6 lg:grid-cols-[320px_1fr]">
        <aside className="space-y-4 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto">
          <div>
            <h1 className="text-3xl font-black tracking-tighter">Widget lab</h1>
            <p className="text-sm text-muted-foreground">
              The app's real widget code, rendered on the web. Click cards in the list to switch.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="rounded-full font-bold" onClick={() => void copyText(snippet, "Settings")}>
              <Copy /> Copy settings
            </Button>
            <Button variant="outline" className="rounded-full font-bold" onClick={() => setStyle({ ...WIDGET_STYLE })}>
              <RotateCcw /> Reset
            </Button>
          </div>

          <Panel title="Preview">
            <Toggle label="Dark home screen" checked={dark} onChange={setDark} />
            <Toggle label="Only favourites in the list" checked={favouritesOnly} onChange={setFavouritesOnly} />
            <label className="flex items-center justify-between gap-3 text-sm font-medium">
              Card widget shows
              <select value={cardId} onChange={(e) => setCardId(e.target.value)} className="rounded-md border bg-background px-2 py-1 text-sm">
                {CARDS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.barcodeFormat ?? "none"})
                  </option>
                ))}
              </select>
            </label>
          </Panel>

          {(
            [
              ["Favourites widget", (k: string) => !k.startsWith("card")],
              ["Card widget", (k: string) => k.startsWith("card")],
            ] as const
          ).map(([title, pick]) => (
          <Panel key={title} title={title}>
            {Object.entries(style).filter(([key]) => pick(key)).map(([key, value]) => {
              const set = (v: string | number | boolean) => setStyle((s) => ({ ...s, [key]: v }) as WidgetStyle);
              const options = ENUMS[key as keyof typeof ENUMS];
              if (options) {
                return (
                  <label key={key} className="flex items-center justify-between gap-3 text-sm font-medium">
                    {key}
                    <select value={String(value)} onChange={(e) => set(e.target.value)} className="rounded-md border bg-background px-2 py-1 text-sm">
                      {options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  </label>
                );
              }
              if (typeof value === "boolean") return <Toggle key={key} label={key} checked={value} onChange={set} />;
              const [min, max, step] = RANGES[key] ?? [0, 100, 1];
              return (
                <label key={key} className="block space-y-1">
                  <span className="flex items-center justify-between text-sm font-medium">
                    {key}
                    <span className="font-mono text-xs">{String(value)}</span>
                  </span>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={Number(value)}
                    onChange={(e) => set(Number(e.target.value))}
                    className="w-full accent-[#F27655]"
                  />
                </label>
              );
            })}
          </Panel>
          ))}

          {log && <p className="rounded-xl bg-background p-3 font-mono text-xs ring-1 ring-border">{log}</p>}
        </aside>

        <main
          className={cn("space-y-8 rounded-[2rem] p-6 sm:p-8", dark ? "text-white" : "text-neutral-900")}
          style={{
            background: dark
              ? "radial-gradient(120% 80% at 20% 0%, #3b3f5c 0%, #1b1d2a 45%, #0b0c12 100%)"
              : "radial-gradient(120% 80% at 20% 0%, #fde7d6 0%, #dfe7f3 50%, #c9d4e6 100%)",
          }}
        >
          <Section title="Favourites widget">
            {SIZES.wallet.map((sz) => {
              const key = `wallet-${sz.label}`;
              const current = list.find((c) => c.id === shown[key]) ?? list[0] ?? null;
              return (
                <Frame key={key} label={sz.label} w={sz.w} h={sz.h} onClick={onClick(key)}>
                  <FavouritesWidget shown={current} cards={list} width={sz.w} height={sz.h} dark={dark} style={style} />
                </Frame>
              );
            })}
          </Section>
          <Section title="Card widget">
            {SIZES.card.map((sz) => (
              <Frame key={sz.label} label={sz.label} w={sz.w} h={sz.h} onClick={onClick(`card-${sz.label}`)}>
                <CardWidget card={CARDS.find((c) => c.id === cardId) ?? null} width={sz.w} height={sz.h} dark={dark} style={style} />
              </Frame>
            ))}
          </Section>
          <Section title="Empty">
            <Frame label="Favourites, no cards" w={250} h={170} onClick={onClick("empty-wallet")}>
              <FavouritesWidget shown={null} cards={[]} width={250} height={170} dark={dark} style={style} />
            </Frame>
            <Frame label="Card, none chosen" w={250} h={170} onClick={onClick("empty-card")}>
              <CardWidget card={null} width={250} height={170} dark={dark} style={style} />
            </Frame>
          </Section>
        </main>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xs font-extrabold tracking-widest uppercase opacity-70">{title}</h2>
      <div className="flex flex-wrap items-start gap-6">{children}</div>
    </section>
  );
}

function Frame({ label, w, h, onClick, children }: { label: string; w: number; h: number; onClick: (a: string, d?: Record<string, unknown>) => void; children: ReactNode }) {
  return (
    <figure className="space-y-2">
      <WidgetClickContext.Provider value={onClick}>
        <div style={{ width: w, height: h, display: "flex", flexDirection: "column" }} className="drop-shadow-xl">
          {children}
        </div>
      </WidgetClickContext.Provider>
      <figcaption className="text-xs font-semibold opacity-60">
        {label} · {w}×{h}dp
      </figcaption>
    </figure>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl bg-background p-4 shadow-sm ring-1 ring-border">
      <h2 className="text-xs font-extrabold tracking-widest text-muted-foreground uppercase">{title}</h2>
      {children}
    </section>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm font-medium">
      {label}
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[#F27655]" />
    </label>
  );
}
