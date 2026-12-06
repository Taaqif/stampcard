import { Copy, ImageUp, RotateCcw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { BRAND, StampMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";
import { STAMP_DEFAULTS, type StampGeometry } from "@/lib/stamp.mjs";
import { cn } from "@/lib/utils";

/**
 * Dev-only brand lab (/brand-lab): tune the stamp geometry live, then "Copy settings" and paste the result into
 * STAMP_DEFAULTS in src/lib/stamp.mjs; `node scripts/brand.mjs` + the asset export regenerate the static files.
 */

type NumKey = Exclude<keyof StampGeometry, "squareCorners">;
const CONTROLS: { group: string; items: { key: NumKey; label: string; min: number; max: number; step: number }[] }[] = [
  {
    group: "Perforations",
    items: [
      { key: "teeth", label: "Notches per side", min: 2, max: 10, step: 1 },
      { key: "notchChord", label: "Notch width", min: 1, max: 10, step: 0.1 },
      { key: "notchDepth", label: "Notch depth", min: 0, max: 5, step: 0.1 },
      { key: "bumpHeight", label: "Tooth roundness (0 = flat)", min: 0, max: 4, step: 0.1 },
    ],
  },
  {
    group: "Stamp",
    items: [
      { key: "lo", label: "Edge inset (size)", min: 2, max: 16, step: 0.5 },
      { key: "frame", label: "Frame thickness", min: 2, max: 14, step: 0.1 },
      { key: "windowRadius", label: "Window corner radius", min: 0, max: 8, step: 0.1 },
      { key: "tilt", label: "Tilt (°)", min: -30, max: 30, step: 0.5 },
    ],
  },
  {
    group: "Star",
    items: [
      { key: "starR", label: "Outer radius", min: 4, max: 18, step: 0.1 },
      { key: "starRi", label: "Inner radius", min: 2, max: 12, step: 0.1 },
      { key: "starRound", label: "Point roundness", min: 0, max: 8, step: 0.1 },
      { key: "starCy", label: "Vertical position", min: 26, max: 38, step: 0.1 },
    ],
  },
];

const STORE = "stampcard-brand-lab";
type LabState = StampGeometry & { outlineWidth: number; iconPad: number };
const DEFAULTS: LabState = { ...STAMP_DEFAULTS, outlineWidth: 1.6, iconPad: 0.15 };

function load(): LabState {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(STORE) ?? "{}") as Partial<LabState>) };
  } catch {
    return DEFAULTS;
  }
}

export function BrandLabPage() {
  const [s, setS] = useState<LabState>(load);
  const [ref, setRef] = useState<string | null>(null);
  const [refOpacity, setRefOpacity] = useState(0.5);
  const [refScale, setRefScale] = useState(1);
  useEffect(() => localStorage.setItem(STORE, JSON.stringify(s)), [s]);

  // Keep hi symmetric with lo so the stamp stays centred in its 64-unit box.
  const g: StampGeometry = { ...s, hi: 64 - s.lo };
  const set = (k: keyof LabState, v: number | boolean) => setS((p) => ({ ...p, [k]: v }));

  const snippet = `export const STAMP_DEFAULTS = ${JSON.stringify(
    Object.fromEntries(Object.keys(STAMP_DEFAULTS).map((k) => [k, g[k as keyof StampGeometry]])),
    null,
    2,
  ).replace(/"(\w+)":/g, "$1:")};\n// avatar outlineWidth: ${s.outlineWidth}, icon pad: ${s.iconPad}`;

  return (
    <div className="min-h-dvh bg-muted/40">
      <div className="mx-auto grid max-w-7xl gap-6 p-4 sm:p-6 lg:grid-cols-[340px_1fr]">
        {/* Controls */}
        <aside className="space-y-5 lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto">
          <div>
            <h1 className="text-3xl font-black tracking-tighter">Brand lab</h1>
            <p className="text-sm text-muted-foreground">Tune the stamp live. Saved in this browser.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              className="rounded-full font-bold"
              onClick={() => void copyText(snippet, "Settings").then(() => console.log(snippet))}
            >
              <Copy /> Copy settings
            </Button>
            <Button variant="outline" className="rounded-full font-bold" onClick={() => setS(DEFAULTS)}>
              <RotateCcw /> Reset
            </Button>
          </div>

          {CONTROLS.map(({ group, items }) => (
            <Panel key={group} title={group}>
              {items.map((c) => (
                <Slider
                  key={c.key}
                  label={c.label}
                  min={c.min}
                  max={c.max}
                  step={c.step}
                  value={g[c.key]}
                  onChange={(v) => set(c.key, v)}
                />
              ))}
              {group === "Perforations" && (
                <label className="flex items-center justify-between gap-3 text-sm font-medium">
                  Square corners
                  <input
                    type="checkbox"
                    checked={s.squareCorners}
                    onChange={(e) => set("squareCorners", e.target.checked)}
                    className="size-4 accent-[#F27655]"
                  />
                </label>
              )}
            </Panel>
          ))}

          <Panel title="Usage">
            <Slider
              label="Avatar border width"
              min={0}
              max={5}
              step={0.1}
              value={s.outlineWidth}
              onChange={(v) => set("outlineWidth", v)}
            />
            <Slider
              label="App icon padding"
              min={0.05}
              max={0.3}
              step={0.01}
              value={s.iconPad}
              onChange={(v) => set("iconPad", v)}
            />
          </Panel>

          <Panel title="Reference overlay">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
              <ImageUp className="size-4" /> {ref ? "Change image" : "Choose an image"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setRef(URL.createObjectURL(file));
                }}
              />
            </label>
            {ref && (
              <>
                <Slider label="Opacity" min={0} max={1} step={0.05} value={refOpacity} onChange={setRefOpacity} />
                <Slider label="Scale" min={0.3} max={3} step={0.01} value={refScale} onChange={setRefScale} />
                <button type="button" className="text-sm font-semibold text-destructive" onClick={() => setRef(null)}>
                  Remove
                </button>
              </>
            )}
          </Panel>

          <details className="rounded-2xl bg-background p-4 text-xs shadow-sm ring-1 ring-border">
            <summary className="cursor-pointer font-bold">Current values</summary>
            <pre className="mt-2 overflow-x-auto">{snippet}</pre>
          </details>
        </aside>

        {/* Previews */}
        <main className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <Stage className="bg-[#F5F5F5]">
              <div className="relative size-72">
                <StampMark geometry={g} className="size-full text-[#0F1115]" />
                {ref && (
                  <img
                    src={ref}
                    alt=""
                    className="pointer-events-none absolute inset-0 m-auto max-w-none object-contain"
                    style={{ opacity: refOpacity, width: `${refScale * 100}%`, height: `${refScale * 100}%` }}
                  />
                )}
              </div>
            </Stage>
            <Stage className="bg-[#0F1115]">
              <StampMark geometry={g} className="size-72 text-white" />
            </Stage>
          </div>

          <Stage className="flex-wrap gap-8 bg-background">
            <Icon g={g} pad={s.iconPad} bg={BRAND.charcoal} stamp="#fff" />
            <Icon g={g} pad={s.iconPad} bg={BRAND.coral} stamp="#fff" mono />
            <Icon g={g} pad={s.iconPad} bg={BRAND.light} stamp={BRAND.charcoal} />
            <StampMark geometry={g} mono className="size-28 text-[#0F1115] dark:text-white" />
          </Stage>

          <div className="grid gap-6 md:grid-cols-2">
            <Stage className="justify-start bg-[#0F1115] px-8 text-white">
              <Wordmark g={g} />
            </Stage>
            <Stage className="justify-start bg-white px-8 text-[#0F1115]">
              <Wordmark g={g} />
            </Stage>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            {(
              [
                ["bg-white", "bg-[#0a0a0a] text-white", "Light mode"],
                ["bg-[#0a0a0a]", "bg-[#fafafa] text-[#0a0a0a]", "Dark mode"],
              ] as const
            ).map(([page, avatar, label]) => (
              <Stage key={label} className={cn("flex-col gap-10", page)}>
                <div className="relative">
                  <div className={cn("grid size-24 place-items-center rounded-full text-2xl font-bold", avatar)}>
                    CT
                  </div>
                  <StampMark
                    geometry={g}
                    paper="#fff"
                    outline="#fff"
                    outlineWidth={s.outlineWidth}
                    className="absolute -right-5 -bottom-6 size-[4.5rem] text-[#0F1115] drop-shadow-[0_2px_4px_rgb(0_0_0/0.35)]"
                  />
                </div>
                <p className={cn("text-xs font-bold", page.includes("0a0a0a") ? "text-white/60" : "text-black/50")}>
                  Avatar badge · {label}
                </p>
              </Stage>
            ))}
          </div>

          <Stage className="flex-wrap items-end gap-6 bg-background">
            {[16, 24, 32, 48, 64].map((px) => (
              <div key={px} className="flex flex-col items-center gap-2">
                <div className="flex gap-2">
                  <div className="grid place-items-center rounded bg-white p-1 ring-1 ring-border">
                    <StampMark geometry={g} className="text-[#0F1115]" style={{ width: px, height: px }} />
                  </div>
                  <div className="grid place-items-center rounded bg-[#0F1115] p-1">
                    <StampMark geometry={g} className="text-white" style={{ width: px, height: px }} />
                  </div>
                </div>
                <span className="text-xs font-semibold text-muted-foreground">{px}px</span>
              </div>
            ))}
          </Stage>
        </main>
      </div>
    </div>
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

function Slider({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="flex items-center justify-between gap-2 text-sm font-medium">
        {label}
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => e.target.value !== "" && onChange(Number(e.target.value))}
          className="w-20 rounded-md border bg-transparent px-2 py-0.5 text-right font-mono text-xs"
        />
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#F27655]"
      />
    </label>
  );
}

function Stage({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-h-40 items-center justify-center rounded-3xl p-6 shadow-sm ring-1 ring-black/5",
        className,
      )}
    >
      {children}
    </div>
  );
}

function Icon({
  g,
  pad,
  bg,
  stamp,
  mono,
}: {
  g: StampGeometry;
  pad: number;
  bg: string;
  stamp: string;
  mono?: boolean;
}) {
  return (
    <div className="relative size-28 rounded-[22.5%]" style={{ backgroundColor: bg }}>
      <StampMark
        geometry={g}
        mono={mono}
        className="absolute"
        style={{
          color: stamp,
          inset: `${pad * 100}%`,
          width: `${(1 - 2 * pad) * 100}%`,
          height: `${(1 - 2 * pad) * 100}%`,
        }}
      />
    </div>
  );
}

function Wordmark({ g }: { g: StampGeometry }) {
  return (
    <div className="flex items-center gap-2">
      <StampMark geometry={g} className="size-20 shrink-0" />
      <span className="text-5xl font-extrabold tracking-[-0.045em]">Stamp Card</span>
    </div>
  );
}
