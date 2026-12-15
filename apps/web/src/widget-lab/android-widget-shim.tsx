/**
 * Web stand-ins for react-native-android-widget's primitives (dev-only /widget-lab), so the app's real widget
 * code renders in the browser. Mirrors the Android semantics the widgets rely on: FlexWidget is a column by
 * default, sizes are dp (= CSS px here), "match_parent" fills, letterSpacing is in em, OverlapWidget stacks.
 */
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";

type Click = { clickAction?: string; clickActionData?: Record<string, unknown> };
type Style = Record<string, unknown>;

export const WidgetClickContext = createContext<(action: string, data?: Record<string, unknown>) => void>(() => undefined);

const FONTS: Record<string, { family: string; weight: number }> = {
  "Geist-Bold": { family: "'Geist Variable', sans-serif", weight: 700 },
  "Geist-Black": { family: "'Geist Variable', sans-serif", weight: 900 },
  "GeistMono-Bold": { family: "'Geist Mono Variable', monospace", weight: 700 },
};

const size = (v: unknown) => (v === "match_parent" ? "100%" : typeof v === "number" ? v : undefined);

function boxCss(s: Style): CSSProperties {
  const c: CSSProperties = { boxSizing: "border-box", flexShrink: 0, minWidth: 0, minHeight: 0 };
  const n = (k: string) => (typeof s[k] === "number" ? (s[k] as number) : undefined);
  if (s.width !== undefined) c.width = size(s.width);
  if (s.height !== undefined) c.height = size(s.height);
  if (typeof s.flex === "number") Object.assign(c, { flex: `${s.flex} 1 0`, flexShrink: 1 });
  // Only set what's given: an undefined longhand after a shorthand would clear it in the DOM.
  const put = (k: keyof CSSProperties, v: number | undefined) => {
    if (v !== undefined) (c as Record<string, unknown>)[k] = v;
  };
  put("margin", n("margin"));
  put("marginTop", n("marginTop") ?? n("marginVertical"));
  put("marginBottom", n("marginBottom") ?? n("marginVertical"));
  put("marginLeft", n("marginLeft") ?? n("marginHorizontal"));
  put("marginRight", n("marginRight") ?? n("marginHorizontal"));
  put("padding", n("padding"));
  put("paddingTop", n("paddingTop") ?? n("paddingVertical"));
  put("paddingBottom", n("paddingBottom") ?? n("paddingVertical"));
  put("paddingLeft", n("paddingLeft") ?? n("paddingHorizontal"));
  put("paddingRight", n("paddingRight") ?? n("paddingHorizontal"));
  c.backgroundColor = s.backgroundColor as string | undefined;
  put("borderRadius", n("borderRadius"));
  for (const k of ["borderTopLeftRadius", "borderTopRightRadius", "borderBottomLeftRadius", "borderBottomRightRadius"] as const) {
    if (n(k) !== undefined) c[k] = n(k);
  }
  if (n("borderWidth")) Object.assign(c, { border: `${n("borderWidth")}px solid ${s.borderColor as string}` });
  if (s.overflow === "hidden") c.overflow = "hidden";
  return c;
}

type OnClick = (action: string, data?: Record<string, unknown>) => void;

function clickable(p: Click, onClick: OnClick) {
  if (!p.clickAction) return {};
  return {
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      onClick(p.clickAction!, p.clickActionData);
    },
    // Layers of an OverlapWidget let taps through (like Android, where only clickable views catch them).
    style: { cursor: "pointer", pointerEvents: "auto" as const },
  };
}

export function FlexWidget(p: Click & { style?: Style; children?: ReactNode; accessibilityLabel?: string }) {
  const onClick = useContext(WidgetClickContext);
  const s = p.style ?? {};
  const click = clickable(p, onClick);
  return (
    <div
      aria-label={p.accessibilityLabel}
      onClick={click.onClick}
      style={{
        display: "flex",
        flexDirection: s.flexDirection === "row" ? "row" : "column",
        alignItems: (s.alignItems as string) ?? "flex-start",
        justifyContent: (s.justifyContent as string) ?? "flex-start",
        ...boxCss(s),
        ...click.style,
      }}
    >
      {p.children}
    </div>
  );
}

export function OverlapWidget(p: Click & { style?: Style; children?: ReactNode; accessibilityLabel?: string }) {
  const onClick = useContext(WidgetClickContext);
  const click = clickable(p, onClick);
  return (
    <div aria-label={p.accessibilityLabel} onClick={click.onClick} style={{ position: "relative", ...boxCss(p.style ?? {}), ...click.style }}>
      {[p.children].flat(3).filter(Boolean).map((child, i) => (
        <div key={i} style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", pointerEvents: "none" }}>
          {child as ReactNode}
        </div>
      ))}
    </div>
  );
}

export function TextWidget(p: Click & { text: string; style?: Style; maxLines?: number; truncate?: string }) {
  const onClick = useContext(WidgetClickContext);
  const s = p.style ?? {};
  const font = FONTS[s.fontFamily as string] ?? { family: "sans-serif", weight: 400 };
  const click = clickable(p, onClick);
  return (
    <span
      onClick={click.onClick}
      style={{
        display: "block",
        ...boxCss(s),
        maxWidth: "100%",
        fontFamily: font.family,
        fontWeight: font.weight,
        fontSize: s.fontSize as number,
        color: s.color as string,
        letterSpacing: typeof s.letterSpacing === "number" ? `${s.letterSpacing}em` : undefined,
        textAlign: s.textAlign as CSSProperties["textAlign"],
        lineHeight: 1.2,
        ...(p.maxLines === 1 ? { whiteSpace: "nowrap", overflow: "hidden", textOverflow: p.truncate ? "ellipsis" : "clip" } : {}),
        ...click.style,
      }}
    >
      {p.text}
    </span>
  );
}

export function SvgWidget(p: Click & { svg: string; style?: Style }) {
  const onClick = useContext(WidgetClickContext);
  const click = clickable(p, onClick);
  // Fill the box like the widget's ImageView does; keep preserveAspectRatio if the widget set one (stretched barcodes).
  const aspect = /<svg\b[^>]*preserveAspectRatio=/.test(p.svg) ? "" : ' preserveAspectRatio="xMidYMid meet"';
  const svg = p.svg.replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(?:width|height)="[^"]*"/g, "").replace(/^<svg/, `<svg width="100%" height="100%"${aspect}`));
  return <div onClick={click.onClick} style={{ ...boxCss(p.style ?? {}), display: "flex", ...click.style }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function ImageWidget(p: Click & { image: string; imageWidth: number; imageHeight: number; radius?: number; resizeMode?: string; style?: Style }) {
  return (
    <img
      src={p.image}
      alt=""
      style={{ ...boxCss(p.style ?? {}), width: p.imageWidth, height: p.imageHeight, borderRadius: p.radius, objectFit: p.resizeMode === "contain" ? "contain" : "cover" }}
    />
  );
}

export function ListWidget(p: { style?: Style; children?: ReactNode }) {
  return <div style={{ display: "flex", flexDirection: "column", overflowY: "auto", ...boxCss(p.style ?? {}) }}>{p.children}</div>;
}
