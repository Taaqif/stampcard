import { cardForeground, BARCODE_2D, formatCardNumber, RECT_RADIUS, RECT_RATIO, resolveLogoShape, SQUARE_RADIUS } from "@stampcard/shared";
import { FlexWidget, ImageWidget, ListWidget, OverlapWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { ColorProp, HexColor } from "react-native-android-widget/lib/typescript/widgets/utils/style.props";
import { renderBarcode } from "@/lib/barcode";
import type { LocalCard } from "@/lib/cards";
import { stampSvg, widgetLogo } from "../data";

/*
 * Home-screen widgets, drawn by react-native-android-widget. Also rendered on the web at /widget-lab (dev only),
 * with web stand-ins for the widget primitives, to tune WIDGET_STYLE live: paste the lab's copied values below.
 */

/*
 * Note for this file: react-native-android-widget builds the widget by calling components as plain functions. No
 * hooks, no fragments (<>…</>): use arrays (with no `false` in them) for several children.
 */

/** Widgets use the same Geist files as the app (copied into the APK by the widget config plugin). */
const F = { bold: "Geist-Bold", black: "Geist-Black", mono: "GeistMono-Bold" };

export const WIDGET_STYLE = {
  /** Widget background: the shown card's own colour, or a neutral dark / light frame. */
  background: "card" as "card" | "dark" | "light",
  /**
   * Wallet: where the shown card's colour goes. "bleed" = the top of the widget, out to its edges, around the
   * barcode; "frame" = a border around the barcode only; "background" = the whole widget. The rest stays neutral.
   */
  colour: "bleed" as "bleed" | "frame" | "background",
  frameWidth: 6,
  /** Bleed corners: the coloured area's top (at the widget edge) and bottom (where it meets the list). */
  bleedTopRadius: 18.5,
  bleedRadius: 18.5,
  /** Bleed: the barcode panel's own corners, top and bottom. */
  bleedPanelTopRadius: 20,
  bleedPanelBottomRadius: 20,
  /** Bleed: derive the panel corners from the coloured area's minus the frame width (parallel curves). */
  bleedConcentric: true,
  /** Widget corners: matches One UI's widget stack (52px at 450dpi). Keep equal to bleedTopRadius and cardRadius. */
  radius: 18.5,
  pad: 7,
  /** Space between the barcode panel and the card list (the Wallet widget measures it from the panel, coloured
   * edge included, and matches it to bottomPad). */
  gap: 20,
  /**
   * Space under the card list. In a widget stack the launcher draws its page dots over the bottom edge of the
   * widget, so the cards stay clear of them.
   */
  bottomPad: 18,
  panelRadius: 20,
  /** Card list (Wallet widget): tiles of the logo alone on the card's colour, or logo and name per card. */
  list: "logos" as "names" | "logos",
  /** Auto = 3 (4) when the widget is at least threeColumnsWidth (fourColumnsWidth) wide and every listed logo is
   * square, else 2. */
  columns: "auto" as "auto" | 1 | 2 | 3 | 4,
  threeColumnsWidth: 320,
  fourColumnsWidth: 380,
  /** Narrowest a list tile may get: fewer columns than asked for when they wouldn't fit. */
  minTileWidth: 60,
  /** Rows of cards in view under the barcode (fewer only when the barcode would get too small to scan, never
   * under one); the list scrolls to the rest. */
  maxRows: 2,
  /** Most cards in the list (the user's "Most cards"); 999 = all of them. */
  maxCards: 999,
  rowHeight: 41,
  rowGap: 5,
  /** Capped at half the row height: the maximum (99) always gives a full pill. */
  rowRadius: 99,
  /** Every logo sits in a slot this wide, so names line up (a wider logo widens its own slot). */
  logoSlot: 40,
  logoSize: 29,
  /** Wide logos (width ÷ height) keep their shape up to this, on a white plate, instead of a cropped circle. */
  logoMaxRatio: 2.2,
  /**
   * Wordmarks: logos at least this wide usually spell the name. "fill" = the logo takes the whole row (or the
   * Card widget's name row) and the name is left out; "beside" = drawn like any wide logo, with the name.
   */
  wordmarkRatio: 1.8,
  wordmarks: "fill" as "fill" | "beside",
  /** Fill: space between the row's edge and the logo's white plate. */
  wordmarkInset: 4,
  /** The shown card in the list: filled with its own colour, or just outlined. */
  selected: "fill" as "fill" | "outline",
  /**
   * Wallet: the shown card's logo and name over its barcode: in the coloured area (colour top, frame), on the card's
   * colour (whole widget) or on the widget's background (none). Left out when the barcode would get too small.
   */
  header: true,
  headerHeight: 40,
  headerLogoSize: 22,
  headerNameSize: 15,
  headerPadX: 6,
  /** The stamp mark at the end of the header (with no header it goes back to the barcode panel's corner). */
  headerStamp: 26,
  /** Small stamp mark in the barcode panel's corner. */
  stamp: true,
  stampSize: 32,
  /** Wallet: the stamp sits in the panel's bottom-right corner, this far in from the edges. */
  stampInset: 4,
  /** Card widget (one card). "same" = the background setting above. */
  cardBackground: "same" as "same" | "card" | "dark" | "light",
  cardRadius: 18.5,
  cardPad: 7,
  /** cardRadius minus cardPad, so the two curves run parallel. */
  cardPanelRadius: 11.5,
  /** Logo and name: under or over the barcode, or not shown. */
  cardLabel: "above" as "below" | "above" | "none",
  cardLabelAlign: "left" as "left" | "center",
  cardNameSize: 16,
  /** Name row padding: from the sides, between it and the barcode, and from the widget's top/bottom edge. */
  cardLabelPadX: 7,
  cardLabelGap: 6,
  cardLabelPadEdge: 4,
  cardLogoSize: 21,
  /** Stamp mark: in the barcode panel's corner, at the end of the name row, or not shown. */
  cardStamp: "panel" as "panel" | "label" | "none",
  cardStampCorner: "bottom-right" as Corner,
  cardStampInset: 2,
  /** Print the number under the barcode. Off hides it, except when there is no barcode at all. */
  showNumber: true,
  /** The number goes under linear (1D) codes only: 2D codes need the room. */
  numberUnder1d: true,
};
export type WidgetStyle = typeof WIDGET_STYLE;
type Corner = "top-right" | "top-left" | "bottom-right" | "bottom-left";

const hex = (c: string) => c as HexColor;
const rgba = (c: string, a: number) => {
  const n = Number.parseInt(c.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})` as ColorProp;
};
const open = (id: string) => ({
  clickAction: "OPEN_URI" as const,
  clickActionData: { uri: `stampcard://card/${id}` },
});
/** Handled in the task handler: show this card's barcode in the widget (no app launch). */
export const SELECT = "SELECT_CARD";
const MIN_CODE = 84;

const corners = (r: number | { top: number; bottom: number }) => {
  const { top, bottom } = typeof r === "number" ? { top: r, bottom: r } : r;
  return {
    borderTopLeftRadius: top,
    borderTopRightRadius: top,
    borderBottomLeftRadius: bottom,
    borderBottomRightRadius: bottom,
  };
};

/** `on` / `onFg`: the shown card in the list (null = use that card's own colour). */
type Palette = {
  bg: string;
  fg: string;
  row: ColorProp;
  rowFg: string;
  on: string | null;
  onFg: string | null;
};
function palette(s: WidgetStyle, shown: LocalCard | null, dark: boolean): Palette {
  const mode = s.background === "card" && !shown ? (dark ? "dark" : "light") : s.background;
  if (mode === "card" && shown) {
    const fg = cardForeground(shown.color, shown.textColor);
    // On its own colour the shown card can't be filled with it: invert instead.
    return {
      bg: shown.color,
      fg,
      row: rgba(fg, 0.14),
      rowFg: fg,
      on: fg,
      onFg: shown.color,
    };
  }
  return mode === "dark" || (mode !== "light" && dark)
    ? {
        bg: "#0F1115",
        fg: "#ffffff",
        row: hex("#1d1f26"),
        rowFg: "#f4f4f5",
        on: null,
        onFg: null,
      }
    : {
        bg: "#ffffff",
        fg: "#0F1115",
        row: hex("#f1f1f3"),
        rowFg: "#0F1115",
        on: null,
        onFg: null,
      };
}

/** Width ÷ height of a box that fits the logo: square for round and tall logos, wider (up to a limit) for wide ones. */
const logoRatio = (r: number, max: number) => (r >= 1.2 ? Math.min(r, max) : 1);
/** The card's logo shape (its own choice, or the best guess from the logo's proportions), as the app draws it. */
const shapeOf = (card: LocalCard) => resolveLogoShape(card.logoShape, widgetLogo(card)?.ratio);
const isWordmark = (card: LocalCard, s: WidgetStyle) =>
  s.wordmarks === "fill" && shapeOf(card) === "rect" && (widgetLogo(card)?.ratio ?? 0) >= s.wordmarkRatio;

/**
 * The card's logo, like the app's CardLogo, in the card's shape: a circle or square it fills, or (rectangle) a 2:1
 * box (narrower when the space allows less) it sits in whole. No logo: the initial on the card's colour.
 */
function Logo({ card, size, s, pill }: { card: LocalCard; size: number; s: WidgetStyle; /** Inside a pill tile: a rectangle takes the pill's shape (its corners would poke past the tile's curves). */ pill?: boolean }) {
  const logo = widgetLogo(card);
  if (logo) {
    const shape = shapeOf(card);
    // The shape's box: a circle or square, or (rectangle) up to 2:1.
    const bw = shape === "rect" ? Math.round(size * Math.min(RECT_RATIO, Math.max(1, s.logoMaxRatio))) : size;
    // Sized here, not by resizeMode: the widget library scales the bitmap to exactly imageWidth × imageHeight first,
    // which stretched every logo that wasn't the box's shape. Rectangle: the logo whole at its own proportions.
    // Circle and square fill the box; a logo that isn't nearly square (it would visibly stretch, and a widget can't
    // crop it) is drawn whole at its own proportions instead.
    const ratio = logo.ratio > 0 ? logo.ratio : 1;
    const fill = shape !== "rect" && ratio > 0.9 && ratio < 1.1;
    let iw = fill ? size : Math.min(bw, size * ratio);
    let ih = fill ? size : Math.min(size, iw / ratio);
    if (pill && shape === "rect") {
      // Inside a pill tile: the logo keeps its own (lightly rounded) corners, shrunk just enough that they clear the
      // tile's round ends. Rounding the logo itself into a pill cut off logos that run to their corners.
      const half = size / 2;
      const straight = Math.max(0, (size * Math.max(1, s.logoMaxRatio)) / 2 - half);
      const fits = (k: number) => {
        const x = (iw * k) / 2 - straight;
        const y = (ih * k) / 2;
        return x <= 0 ? y <= half : x * x + y * y <= half * half;
      };
      let lo = 0.3;
      let hi = 1;
      if (!fits(hi)) {
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          if (fits(mid)) lo = mid;
          else hi = mid;
        }
        iw *= lo;
        ih *= lo;
      }
    }
    iw = Math.max(1, Math.round(iw));
    ih = Math.max(1, Math.round(ih));
    const short = Math.min(iw, ih);
    const radius = shape === "circle" ? short / 2 : shape === "rect" ? Math.round(ih * RECT_RADIUS) : Math.round(short * SQUARE_RADIUS);
    return (
      <FlexWidget style={{ width: bw, height: size, alignItems: "center", justifyContent: "center" }}>
        <ImageWidget image={logo.uri} imageWidth={iw} imageHeight={ih} radius={radius} resizeMode="contain" />
      </FlexWidget>
    );
  }
  return (
    <FlexWidget
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: hex(card.color),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <TextWidget
        text={card.name.trim().charAt(0).toUpperCase() || "?"}
        style={{
          fontSize: size * 0.46,
          fontFamily: F.black,
          color: hex(cardForeground(card.color, card.textColor)),
        }}
      />
    </FlexWidget>
  );
}

/**
 * A logo at the largest size that fits w × h, rounded, exactly its shape. Nothing behind it: a white box there bled
 * out at the rounded edges as a faint ring.
 */
function Plate({ uri, ratio, w, h }: { uri: `data:image${string}`; ratio: number; w: number; h: number }) {
  const iw = Math.max(1, Math.round(Math.min(w, h * ratio)));
  const ih = Math.max(1, Math.round(iw / ratio));
  const r = Math.round(Math.min(iw, ih) * 0.24);
  return (
    <ImageWidget image={uri} imageWidth={iw} imageHeight={ih} radius={r} resizeMode="contain" />
  );
}

/** A wordmark as large as fits a w × h space (the name is in the logo). */
function Wordmark({ card, w, h }: { card: LocalCard; w: number; h: number }) {
  const logo = widgetLogo(card)!;
  return (
    <FlexWidget style={{ width: w, height: h, alignItems: "center", justifyContent: "center" }}>
      <Plate uri={logo.uri} ratio={logo.ratio} w={w} h={h} />
    </FlexWidget>
  );
}

/**
 * The shown card's logo and name over its barcode, and the stamp mark at the right. A wordmark stands alone (it
 * spells the name). `fg`: text colour
 * for what it sits on (the card's colour, or the widget's background).
 */
function Header({ card, fg, s, width }: { card: LocalCard; fg: string; s: WidgetStyle; width: number }) {
  const h = s.headerHeight;
  const size = s.headerLogoSize;
  return (
    <FlexWidget
      style={{
        width,
        height: h,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: s.headerPadX,
      }}
    >
      {isWordmark(card, s) ? (
        <FlexWidget style={{ flex: 1 }}>
          <Plate uri={widgetLogo(card)!.uri} ratio={widgetLogo(card)!.ratio} w={width - s.headerPadX * 2 - s.headerStamp - 8} h={size} />
        </FlexWidget>
      ) : (
        // An array, not a fragment: react-native-android-widget calls each element's type as a function, and a
        // fragment's isn't one (the whole widget then fails to draw).
        [
          <Logo key="logo" card={card} size={size} s={s} />,
          <FlexWidget key="name" style={{ flex: 1, marginLeft: 8 }}>
            <TextWidget text={card.name} maxLines={1} truncate="END" style={{ fontSize: s.headerNameSize, fontFamily: F.black, color: hex(fg) }} />
          </FlexWidget>,
        ]
      )}
      {/* The stamp mark, at the end of the header: in its text colour, with the coral star. */}
      <SvgWidget svg={stampSvg(fg)} style={{ width: s.headerStamp, height: s.headerStamp, marginLeft: 8 }} />
    </FlexWidget>
  );
}

/**
 * Give the SVG the box it's drawn in. With only a viewBox, AndroidSVG picks its own picture size and the
 * widget's ImageView fits that by its aspect ratio, leaving white either side. `stretch` fills the box exactly.
 */
function sized(svg: string, w: number, h: number, stretch: boolean) {
  return svg.replace(/<svg\b/, `<svg width="${w}" height="${h}"${stretch ? ' preserveAspectRatio="none"' : ""}`);
}

/** The barcode on white, sized to the space it gets. Number only for linear codes that don't print it. */
function CodePanel({
  card,
  width,
  height,
  s,
  radius = s.panelRadius,
  stamp = s.stamp,
  corner = "bottom-right",
  inset = s.stampInset,
  frame,
}: {
  card: LocalCard;
  width: number;
  height: number;
  s: WidgetStyle;
  /** One radius, or separate top / bottom corners. */
  radius?: number | { top: number; bottom: number };
  stamp?: boolean;
  corner?: Corner;
  inset?: number;
  /** Coloured border around the white panel (Wallet: the shown card's colour). */
  frame?: { color: string; width: number };
}) {
  if (frame && frame.width > 0) {
    const w = frame.width;
    return (
      <FlexWidget
        style={{
          width: "match_parent",
          height,
          backgroundColor: hex(frame.color),
          borderRadius: (typeof radius === "number" ? radius : radius.top) + w,
          padding: w,
        }}
      >
        <CodePanel card={card} width={width - w * 2} height={height - w * 2} s={s} radius={radius} stamp={stamp} corner={corner} inset={inset} />
      </FlexWidget>
    );
  }
  const f = card.barcodeFormat;
  const is2d = !!f && (BARCODE_2D.has(f) || f === "PDF_417");
  const underNumber = !f || (s.showNumber && s.numberUnder1d && !is2d);
  let code: { svg: string; w: number; h: number } | null = null;
  if (f) {
    const r = renderBarcode(f, card.number);
    if (!("error" in r)) {
      const maxW = width - 12;
      const maxH = height - 20 - (underNumber ? 18 : 0);
      // 2D codes stay square. Linear codes always take the full width: stretching bars sideways keeps their
      // ratios (still scans), so on a short widget they get shorter rather than narrower.
      const w = r.is2d ? Math.min(maxW, maxH) : maxW;
      const h = r.is2d ? w : Math.min(maxH, (w * r.height) / r.width);
      const cw = Math.max(1, Math.round(w));
      const ch = Math.max(1, Math.round(h));
      code = { svg: sized(r.svg, cw, ch, !r.is2d), w: cw, h: ch };
    }
  }
  return (
    <OverlapWidget
      {...open(card.id)}
      accessibilityLabel={`${card.name} barcode`}
      style={{
        width: "match_parent",
        height,
        backgroundColor: "#ffffff",
        ...corners(radius),
      }}
    >
      <FlexWidget
        style={{
          width: "match_parent",
          height: "match_parent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {code && <SvgWidget svg={code.svg} style={{ width: code.w, height: code.h }} />}
        {(underNumber || !code) && (
          <TextWidget
            text={formatCardNumber(card.number, f)}
            maxLines={1}
            truncate="END"
            style={{
              fontSize: code ? 12 : 20,
              fontFamily: F.mono,
              color: "#0a0a0a",
              marginTop: code ? 4 : 0,
              letterSpacing: 0.06,
            }}
          />
        )}
      </FlexWidget>
      {stamp && (
        <FlexWidget
          style={{
            width: "match_parent",
            height: "match_parent",
            alignItems: corner.endsWith("right") ? "flex-end" : "flex-start",
            justifyContent: corner.startsWith("bottom") ? "flex-end" : "flex-start",
            padding: inset,
          }}
        >
          <SvgWidget svg={stampSvg("#0F1115")} style={{ width: s.stampSize, height: s.stampSize }} />
        </FlexWidget>
      )}
    </OverlapWidget>
  );
}

/**
 * A card in the list: logo slot, then the name. Wide logos widen their slot; wordmarks fill the row instead of
 * the name. The shown card is filled with its colour (or outlined).
 */
function Row({ card, on, p, s, width }: { card: LocalCard; on: boolean; p: Palette; s: WidgetStyle; width: number }) {
  const fill = on && s.selected === "fill";
  const bg = fill ? hex(p.on ?? card.color) : p.row;
  const fg = fill ? (p.onFg ?? cardForeground(card.color, card.textColor)) : p.rowFg;
  const radius = Math.min(s.rowRadius, s.rowHeight / 2);
  const box = {
    width,
    height: s.rowHeight,
    borderRadius: radius,
    backgroundColor: bg,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    ...(on && s.selected === "outline" ? { borderWidth: 2, borderColor: hex(p.fg) } : {}),
  };
  const click = { clickAction: SELECT, clickActionData: { id: card.id }, accessibilityLabel: `Show ${card.name}` };
  if (isWordmark(card, s)) {
    const i = s.wordmarkInset;
    return (
      <FlexWidget {...click} style={{ ...box, justifyContent: "center" }}>
        <Wordmark card={card} w={width - i * 2} h={s.rowHeight - i * 2} />
      </FlexWidget>
    );
  }
  const r = shapeOf(card) === "rect" ? RECT_RATIO : 1;
  // A wide logo gets its own width plus the same margin a round one has in the standard slot.
  const slot = Math.max(s.logoSlot, Math.round(s.logoSize * logoRatio(r, s.logoMaxRatio)) + (s.logoSlot - s.logoSize));
  return (
    <FlexWidget {...click} style={box}>
      <FlexWidget
        style={{
          width: slot,
          height: s.rowHeight,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Logo card={card} size={s.logoSize} s={s} />
      </FlexWidget>
      <FlexWidget style={{ width: Math.max(0, width - slot), paddingRight: 10 }}>
        <TextWidget text={card.name} maxLines={1} truncate="END" style={{ fontSize: 13, fontFamily: F.bold, color: hex(fg) }} />
      </FlexWidget>
    </FlexWidget>
  );
}

/**
 * A card in the tile list: its own colour, with the logo centred (round logos in a circle, wide ones on a white
 * plate as wide as the tile allows). No logo: the name. The shown card is outlined.
 */
function Tile({ card, on, p, s, width }: { card: LocalCard; on: boolean; p: Palette; s: WidgetStyle; width: number }) {
  const radius = Math.min(s.rowRadius, s.rowHeight / 2);
  // On a card-coloured widget the shown card's own tile would vanish into it: outline in the widget's text colour.
  // Every tile's logo is the same size, selected or not (it used to shrink when tapped): the ring sits in the margin
  // round it, with a hair of the tile's colour between the two.
  const RING = 2.5;
  const ring = on ? { borderWidth: RING, borderColor: hex(p.fg) } : {};
  const inset = Math.max(s.wordmarkInset, Math.ceil(RING) + 2);
  const size = s.rowHeight - inset * 2;
  const fg = cardForeground(card.color, card.textColor);
  return (
    <FlexWidget
      clickAction={SELECT}
      clickActionData={{ id: card.id }}
      accessibilityLabel={`Show ${card.name}`}
      style={{
        width,
        height: s.rowHeight,
        borderRadius: radius,
        backgroundColor: hex(card.color),
        alignItems: "center",
        justifyContent: "center",
        ...ring,
      }}
    >
      {widgetLogo(card) ? (
        <Logo card={card} size={size} s={{ ...s, logoMaxRatio: Math.max(1, (width - inset * 2) / size) }} pill />
      ) : (
        <FlexWidget style={{ width: width - 16, alignItems: "center" }}>
          <TextWidget text={card.name} maxLines={1} truncate="END" style={{ fontSize: 13, fontFamily: F.bold, color: hex(fg) }} />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

function Empty({ title, hint, p, s, uri }: { title: string; hint: string; p: Palette; s: WidgetStyle; uri?: string }) {
  return (
    <FlexWidget
      {...(uri ? { clickAction: "OPEN_URI", clickActionData: { uri } } : { clickAction: "OPEN_APP" })}
      style={{
        width: "match_parent",
        height: "match_parent",
        backgroundColor: hex(p.bg),
        borderRadius: s.radius,
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <SvgWidget svg={stampSvg(p.fg)} style={{ width: 40, height: 40 }} />
      <TextWidget
        text={title}
        style={{
          fontSize: 15,
          fontFamily: F.bold,
          color: hex(p.fg),
          marginTop: 8,
        }}
      />
      <TextWidget
        text={hint}
        style={{
          fontSize: 12,
          fontFamily: F.bold,
          color: hex(p.fg),
          marginTop: 2,
          textAlign: "center",
        }}
      />
    </FlexWidget>
  );
}

type Props = {
  width: number;
  height: number;
  dark: boolean;
  style?: Partial<WidgetStyle>;
};

/** One chosen card, ready to scan, with its logo and name over or under it. Tap opens it in the app (brightness up). */
export function CardWidget({ card, width, height, dark, style }: Props & { card: LocalCard | null }) {
  const s = { ...WIDGET_STYLE, ...style };
  const p = palette(s.cardBackground === "same" ? s : { ...s, background: s.cardBackground }, card, dark);
  if (!card) return <Empty title="No card chosen" hint="Hold the widget, then tap Settings to pick one" p={p} s={{ ...s, radius: s.cardRadius }} />;
  const contentH = Math.max(s.cardLogoSize, s.cardNameSize * 1.4);
  const rowH = contentH + s.cardLabelGap + s.cardLabelPadEdge;
  // The label gives way to the barcode on small widgets.
  const label = s.cardLabel !== "none" && height - s.cardPad * 2 - rowH >= MIN_CODE ? s.cardLabel : null;
  const center = s.cardLabelAlign === "center";
  const wordmark = s.cardLogoSize > 0 && isWordmark(card, s);
  const labelRow = label && (
    <FlexWidget
      style={{
        width: "match_parent",
        height: rowH,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: center ? "center" : "flex-start",
        paddingHorizontal: s.cardLabelPadX,
        // Gap on the barcode side, edge padding on the outside.
        paddingTop: label === "above" ? s.cardLabelPadEdge : s.cardLabelGap,
        paddingBottom: label === "above" ? s.cardLabelGap : s.cardLabelPadEdge,
      }}
    >
      {wordmark ? (
        // The logo spells the name: show it bigger, on its own.
        <FlexWidget style={center ? {} : { flex: 1 }}>
          <Logo card={card} size={contentH} s={{ ...s, logoMaxRatio: Math.max(s.logoMaxRatio, 5) }} />
        </FlexWidget>
      ) : (
        // An array, not a fragment (see Header), and no `false` in it: the library drops empty children before it
        // flattens arrays, so one inside an array would be drawn as a widget and fail.
        [
          ...(s.cardLogoSize > 0 ? [<Logo key="logo" card={card} size={s.cardLogoSize} s={s} />] : []),
          <FlexWidget key="name" style={center ? {} : { flex: 1 }}>
            <TextWidget
              text={card.name}
              maxLines={1}
              truncate="END"
              style={{
                fontSize: s.cardNameSize,
                fontFamily: F.bold,
                color: hex(p.fg),
                marginLeft: s.cardLogoSize > 0 ? 8 : 0,
              }}
            />
          </FlexWidget>,
        ]
      )}
      {s.cardStamp === "label" && (
        <SvgWidget
          svg={stampSvg(p.fg)}
          style={{
            width: s.stampSize * 0.75,
            height: s.stampSize * 0.75,
            marginLeft: 8,
          }}
        />
      )}
    </FlexWidget>
  );
  return (
    <FlexWidget
      {...open(card.id)}
      style={{
        width: "match_parent",
        height: "match_parent",
        backgroundColor: hex(p.bg),
        borderRadius: s.cardRadius,
        padding: s.cardPad,
      }}
    >
      {label === "above" && labelRow}
      <CodePanel
        card={card}
        width={width - s.cardPad * 2}
        height={height - s.cardPad * 2 - (label ? rowH : 0)}
        s={s}
        radius={s.cardPanelRadius}
        stamp={s.cardStamp === "panel"}
        corner={s.cardStampCorner}
        inset={s.cardStampInset}
      />
      {label === "below" && labelRow}
    </FlexWidget>
  );
}

/** Favourites (or every card) with the shown card's barcode on top: tap a card underneath to switch. */
export function FavouritesWidget({ shown, cards: all, width, height, dark, style }: Props & { shown: LocalCard | null; cards: LocalCard[] }) {
  const s = { ...WIDGET_STYLE, ...style };
  const cards = all.slice(0, s.maxCards);
  const neutral = s.colour !== "background";
  // Frame / bleed: the widget itself stays neutral (dark/light, or the background setting if that isn't "card").
  const p = palette(neutral && s.background === "card" ? { ...s, background: dark ? "dark" : "light" } : s, shown, dark);
  if (!shown) return <Empty title="No cards yet" hint="Tap to add your first card" p={p} s={s} uri="stampcard://new" />;
  const bleed = s.colour === "bleed";
  // Frame and bleed: the barcode sits in a block of the card's colour (with the header in it). Frame: fw 0 = none.
  const fw = s.colour === "frame" || bleed ? s.frameWidth : 0;
  const block = fw > 0;
  const square = (c: LocalCard) => shapeOf(c) !== "rect" || ((widgetLogo(c)?.ratio ?? 1) > 0.85 && (widgetLogo(c)?.ratio ?? 1) < 1.2);
  const allSquare = cards.every(square);
  const want =
    s.columns === "auto"
      ? allSquare && width >= s.fourColumnsWidth ? 4 : allSquare && width >= s.threeColumnsWidth ? 3 : 2
      : Number(s.columns) || 2;
  const fits = Math.max(1, Math.floor((width - s.pad * 2 + s.rowGap) / (s.minTileWidth + s.rowGap)));
  const cols = width >= 250 ? Math.min(want, fits) : 1;
  // Barcode panel to list = list to the widget's bottom: the coloured edge under the panel counts towards it.
  const gap = Math.max(4, s.bottomPad - fw);
  const listH = (r: number) => (r ? r * s.rowHeight + (r - 1) * s.rowGap + gap : 0);
  // Room for the barcode panel once the list, the header and the padding (or the coloured block's border) are out.
  const below = (r: number) => (r ? s.bottomPad : s.pad);
  const codeH = (r: number, head: number) =>
    bleed
      ? height - fw - (head ? 0 : fw) - head - (r ? listH(r) + s.bottomPad : 0)
      : height - (head ? 0 : s.pad) - below(r) - listH(r) - fw * 2 - head;
  // The list gives way first, then the header: the barcode keeps a scannable size.
  let head = s.header ? s.headerHeight : 0;
  const fit = () => {
    let r = Math.min(Math.max(1, s.maxRows), Math.ceil(cards.length / cols));
    while (r > 1 && codeH(r, head) < MIN_CODE) r--;
    return r;
  };
  let rows = fit();
  if (head && codeH(rows, head) < MIN_CODE) {
    head = 0;
    rows = fit();
  }
  const panelH = codeH(rows, head);
  // Every card goes in the list; `rows` is how many are in view, the rest scroll.
  const grid: LocalCard[][] = [];
  if (rows) for (let i = 0; i < cards.length; i += cols) grid.push(cards.slice(i, i + cols));
  // Explicit widths: Android shares flex space out *after* each child's content size, so with `flex` a card
  // with a longer name came out wider than its neighbours (and rows didn't line up).
  const colW = Math.floor((width - s.pad * 2 - (cols - 1) * s.rowGap) / cols);
  const rowItems = grid.map((row, i) => (
    <FlexWidget
      key={i}
      style={{
        width: "match_parent",
        flexDirection: "row",
        paddingBottom: i === grid.length - 1 ? 0 : s.rowGap,
      }}
    >
      {row.map((c, j) => (
        <FlexWidget key={c.id} style={{ width: colW, flexDirection: "row", marginLeft: j === 0 ? 0 : s.rowGap }}>
          {s.list === "logos" ? (
            <Tile card={c} on={c.id === shown.id} p={p} s={s} width={colW} />
          ) : (
            <Row card={c} on={c.id === shown.id} p={p} s={s} width={colW} />
          )}
        </FlexWidget>
      ))}
    </FlexWidget>
  ));
  // A scrolling list when there are more rows than fit; plain rows otherwise (no scroll edge to drag).
  const list = !rows
    ? null
    : grid.length > rows ? (
        <ListWidget style={{ width: "match_parent", height: listH(rows) - gap, marginTop: gap }}>{rowItems}</ListWidget>
      ) : (
        <FlexWidget style={{ width: "match_parent", marginTop: gap }}>{rowItems}</FlexWidget>
      );

  if (bleed) {
    // The card's colour runs to the widget's edges around the header and barcode; the list sits on the neutral
    // part below.
    const top = s.bleedTopRadius;
    const bottom = rows ? s.bleedRadius : top;
    // Concentric: the panel's corners run parallel to the coloured area's, a frame-width in. With the header above
    // it, the top corners match the bottom ones (the same curve all round, not a looser one at the top).
    const inset = Math.max(0, bottom - fw);
    const panel = s.bleedConcentric
      ? { top: head ? inset : Math.max(0, top - fw), bottom: inset }
      : { top: s.bleedPanelTopRadius, bottom: s.bleedPanelBottomRadius };
    // With the header, no colour above it: it has room of its own, and a band there only added space.
    const bleedH = panelH + head + fw + (head ? 0 : fw);
    // The neutral background starts below the coloured area's top corners: drawn under them with the same
    // curve, its edge pixels would show through as a dark rim around the colour.
    const under = Math.min(bleedH / 2, Math.max(top, s.radius));
    return (
      <OverlapWidget style={{ width: "match_parent", height: "match_parent" }}>
        <FlexWidget
          style={{
            width: "match_parent",
            height: "match_parent",
            paddingTop: under,
          }}
        >
          <FlexWidget
            style={{
              width: "match_parent",
              height: "match_parent",
              backgroundColor: hex(p.bg),
              ...corners({ top: 0, bottom: s.radius }),
            }}
          />
        </FlexWidget>
        <FlexWidget style={{ width: "match_parent", height: "match_parent" }}>
          <FlexWidget
            {...open(shown.id)}
            style={{
              width: "match_parent",
              height: bleedH,
              backgroundColor: hex(shown.color),
              ...corners({ top, bottom }),
              padding: fw,
              ...(head ? { paddingTop: 0 } : {}),
            }}
          >
            {head > 0 && <Header card={shown} fg={cardForeground(shown.color, shown.textColor)} s={s} width={width - fw * 2} />}
            <CodePanel card={shown} width={width - fw * 2} height={panelH} s={s} radius={panel} stamp={!head} />
          </FlexWidget>
          {list && (
            <FlexWidget
              style={{
                width: "match_parent",
                paddingHorizontal: s.pad,
                paddingBottom: s.bottomPad,
              }}
            >
              {list}
            </FlexWidget>
          )}
        </FlexWidget>
      </OverlapWidget>
    );
  }
  const inner = width - s.pad * 2;
  // Frame: a block of the card's colour inset in the widget, the header in its top band. Whole widget / none: the
  // header sits straight on the widget's background (the card's colour, or neutral) above the white panel.
  const top = block ? (
    <FlexWidget
      {...open(shown.id)}
      style={{
        width: "match_parent",
        height: panelH + head + fw * 2,
        backgroundColor: hex(shown.color),
        borderRadius: s.panelRadius,
        padding: fw,
      }}
    >
      {head > 0 && <Header card={shown} fg={cardForeground(shown.color, shown.textColor)} s={s} width={inner - fw * 2} />}
      {/* Same curve as the frame, a frame-width in. */}
      <CodePanel card={shown} width={inner - fw * 2} height={panelH} s={s} radius={Math.max(0, s.panelRadius - fw)} stamp={!head} />
    </FlexWidget>
  ) : (
    <FlexWidget {...open(shown.id)} style={{ width: "match_parent", height: panelH + head }}>
      {head > 0 && <Header card={shown} fg={p.fg} s={{ ...s, headerPadX: Math.max(0, s.headerPadX - 4) }} width={inner} />}
      <CodePanel card={shown} width={inner} height={panelH} s={s} stamp={!head} />
    </FlexWidget>
  );
  return (
    <FlexWidget
      style={{
        width: "match_parent",
        height: "match_parent",
        backgroundColor: hex(p.bg),
        borderRadius: s.radius,
        paddingHorizontal: s.pad,
        // The header has room of its own: no padding above it.
        paddingTop: head ? 0 : s.pad,
        paddingBottom: below(rows),
      }}
    >
      {top}
      {list}
    </FlexWidget>
  );
}
