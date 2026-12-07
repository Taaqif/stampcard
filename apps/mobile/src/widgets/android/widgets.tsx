import { BARCODE_2D, formatCardNumber, readableOn } from "@stampcard/shared";
import { FlexWidget, ImageWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { HexColor } from "react-native-android-widget/lib/typescript/widgets/utils/style.props";
import { digitsInBarcode, renderBarcode } from "@/lib/barcode";
import type { LocalCard } from "@/lib/cards";
import { logoDataUri, stampSvg } from "../data";

/** Widgets use the same Geist files as the app (copied into the APK by the widget config plugin). */
const F = { bold: "Geist-Bold", black: "Geist-Black", mono: "GeistMono-Bold" };
const hex = (c: string) => c as HexColor;
const open = (id: string) => ({ clickAction: "OPEN_URI" as const, clickActionData: { uri: `stampcard://card/${id}` } });
/** Handled in the task handler: show this card's barcode in the widget (no app launch). */
export const SELECT = "SELECT_CARD";

const PAD = 14;
const HEADER = 34;
const GAP = 10;
const ROW = 42;
const ROW_GAP = 8;
const MIN_CODE = 84;

type Palette = { bg: string; fg: string; muted: string; chip: string; chipFg: string; chipOn: string; chipOnFg: string };
const DARK: Palette = { bg: "#0F1115", fg: "#ffffff", muted: "#a1a1aa", chip: "#1d1f26", chipFg: "#f4f4f5", chipOn: "#f5f3f0", chipOnFg: "#0F1115" };
const LIGHT: Palette = { bg: "#ffffff", fg: "#0F1115", muted: "#71717a", chip: "#f1f1f3", chipFg: "#0F1115", chipOn: "#0F1115", chipOnFg: "#ffffff" };

function Logo({ card, size }: { card: LocalCard; size: number }) {
  const uri = logoDataUri(card);
  if (uri) {
    return (
      <FlexWidget style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#ffffff", overflow: "hidden" }}>
        <ImageWidget image={uri} imageWidth={size} imageHeight={size} radius={size / 2} resizeMode="cover" />
      </FlexWidget>
    );
  }
  const fg = readableOn(card.color);
  return (
    <FlexWidget style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: hex(card.color), alignItems: "center", justifyContent: "center" }}>
      <TextWidget text={card.name.trim().charAt(0).toUpperCase() || "?"} style={{ fontSize: size * 0.45, fontFamily: F.black, color: hex(fg) }} />
    </FlexWidget>
  );
}

/** The barcode on white, sized to the space left (number underneath when the code doesn't print it). */
function CodePanel({ card, width, height }: { card: LocalCard; width: number; height: number }) {
  const number = formatCardNumber(card.number, card.barcodeFormat);
  const printsDigits = !!card.barcodeFormat && (digitsInBarcode(card.barcodeFormat, card.number) || BARCODE_2D.has(card.barcodeFormat));
  let code: { svg: string; w: number; h: number } | null = null;
  if (card.barcodeFormat) {
    const r = renderBarcode(card.barcodeFormat, card.number, { retailText: true });
    if (!("error" in r)) {
      const maxW = width - 40;
      const maxH = height - 24 - (printsDigits ? 0 : 20);
      let w = r.is2d ? Math.min(maxW, maxH) : maxW;
      let h = (w * r.height) / r.width;
      if (h > maxH) {
        h = maxH;
        w = (h * r.width) / r.height;
      }
      code = { svg: r.svg, w: Math.round(w), h: Math.round(h) };
    }
  }
  return (
    <FlexWidget
      {...open(card.id)}
      accessibilityLabel={`${card.name} barcode`}
      style={{ width: "match_parent", height, backgroundColor: "#ffffff", borderRadius: 22, alignItems: "center", justifyContent: "center", padding: 10 }}
    >
      {code && <SvgWidget svg={code.svg} style={{ width: code.w, height: code.h }} />}
      {(!code || !printsDigits) && (
        <TextWidget
          text={number}
          maxLines={1}
          truncate="END"
          style={{ fontSize: code ? 13 : 22, fontFamily: F.mono, color: "#0a0a0a", marginTop: code ? 4 : 0, letterSpacing: 0.08 }}
        />
      )}
    </FlexWidget>
  );
}

/** One card in the switcher grid: its colour block with the logo, then the name. The shown card is highlighted. */
function Chip({ card, on, p }: { card: LocalCard; on: boolean; p: Palette }) {
  const uri = logoDataUri(card);
  return (
    <FlexWidget
      clickAction={SELECT}
      clickActionData={{ id: card.id }}
      accessibilityLabel={`Show ${card.name}`}
      style={{ flex: 1, height: ROW, borderRadius: 14, backgroundColor: hex(on ? p.chipOn : p.chip), flexDirection: "row", alignItems: "center" }}
    >
      <FlexWidget
        style={{
          width: 52,
          height: ROW,
          backgroundColor: hex(card.color),
          borderTopLeftRadius: 14,
          borderBottomLeftRadius: 14,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {uri ? (
          <ImageWidget image={uri} imageWidth={28} imageHeight={28} radius={14} resizeMode="cover" />
        ) : (
          <TextWidget text={card.name.trim().charAt(0).toUpperCase() || "?"} style={{ fontSize: 18, fontFamily: F.black, color: hex(readableOn(card.color)) }} />
        )}
      </FlexWidget>
      <TextWidget
        text={card.name}
        maxLines={1}
        truncate="END"
        style={{ fontSize: 14, fontFamily: F.bold, color: hex(on ? p.chipOnFg : p.chipFg), marginLeft: 10, marginRight: 10 }}
      />
    </FlexWidget>
  );
}

function Header({ card, p, width }: { card: LocalCard; p: Palette; width: number }) {
  return (
    <FlexWidget style={{ flexDirection: "row", alignItems: "center", width: "match_parent", height: HEADER }}>
      <FlexWidget {...open(card.id)} style={{ flex: 1, flexDirection: "row", alignItems: "center", height: HEADER }}>
        <Logo card={card} size={30} />
        <TextWidget text={card.name} maxLines={1} truncate="END" style={{ fontSize: 15, fontFamily: F.bold, color: hex(p.fg), marginLeft: 10, marginRight: 8 }} />
      </FlexWidget>
      {width >= 240 && (
        <FlexWidget
          clickAction="OPEN_APP"
          accessibilityLabel="Open Stamp Card"
          style={{ height: 30, borderRadius: 10, backgroundColor: "#F27655", flexDirection: "row", alignItems: "center", paddingHorizontal: 10 }}
        >
          <SvgWidget svg={stampSvg("#0F1115", "#ffffff")} style={{ width: 18, height: 18 }} />
          <TextWidget text="Stamp Card" style={{ fontSize: 13, fontFamily: F.black, color: "#0F1115", marginLeft: 5, letterSpacing: -0.02 }} />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

function Empty({ title, hint, p, uri }: { title: string; hint: string; p: Palette; uri?: string }) {
  return (
    <FlexWidget
      {...(uri ? { clickAction: "OPEN_URI", clickActionData: { uri } } : { clickAction: "OPEN_APP" })}
      style={{ width: "match_parent", height: "match_parent", backgroundColor: hex(p.bg), borderRadius: 28, alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <SvgWidget svg={stampSvg(p.fg)} style={{ width: 40, height: 40 }} />
      <TextWidget text={title} style={{ fontSize: 15, fontFamily: F.bold, color: hex(p.fg), marginTop: 8 }} />
      <TextWidget text={hint} style={{ fontSize: 12, fontFamily: F.bold, color: hex(p.muted), marginTop: 2, textAlign: "center" }} />
    </FlexWidget>
  );
}

/**
 * Header (logo + name, Stamp Card badge), the shown card's barcode on white, and — when `cards` are given —
 * a grid of cards underneath to switch which barcode is shown, right on the home screen.
 */
function Wallet({ shown, cards, width, height, dark }: { shown: LocalCard; cards: LocalCard[]; width: number; height: number; dark: boolean }) {
  const p = dark ? DARK : LIGHT;
  const cols = width >= 250 ? 2 : 1;
  const inner = height - PAD * 2 - HEADER - GAP;
  let rows = Math.min(2, Math.ceil(cards.length / cols));
  const gridH = (r: number) => (r ? r * ROW + (r - 1) * ROW_GAP + GAP : 0);
  while (rows > 0 && inner - gridH(rows) < MIN_CODE) rows--;
  const chips = cards.slice(0, rows * cols);
  const grid: LocalCard[][] = [];
  for (let i = 0; i < chips.length; i += cols) grid.push(chips.slice(i, i + cols));
  return (
    <FlexWidget style={{ width: "match_parent", height: "match_parent", backgroundColor: hex(p.bg), borderRadius: 28, padding: PAD, flexDirection: "column" }}>
      <Header card={shown} p={p} width={width} />
      <FlexWidget style={{ width: "match_parent", height: GAP }} />
      <CodePanel card={shown} width={width - PAD * 2} height={inner - gridH(rows)} />
      {grid.map((row, i) => (
        <FlexWidget key={i} style={{ width: "match_parent", flexDirection: "row", marginTop: i === 0 ? GAP : ROW_GAP }}>
          {row.map((c, j) => (
            <FlexWidget key={c.id} style={{ flex: 1, flexDirection: "row", marginLeft: j === 0 ? 0 : ROW_GAP }}>
              <Chip card={c} on={c.id === shown.id} p={p} />
            </FlexWidget>
          ))}
          {/* Odd count: keep the last chip half width. */}
          {row.length < cols && <FlexWidget style={{ flex: 1, marginLeft: ROW_GAP }} />}
        </FlexWidget>
      ))}
    </FlexWidget>
  );
}

/** One chosen card, ready to scan. Tap opens it in the app (brightness up). */
export function CardWidget({ card, width, height, dark }: { card: LocalCard | null; width: number; height: number; dark: boolean }) {
  if (!card) return <Empty title="No card chosen" hint="Hold the widget, then tap Settings to pick one" p={dark ? DARK : LIGHT} />;
  return <Wallet shown={card} cards={[]} width={width} height={height} dark={dark} />;
}

/** Favourites (or every card) as a switcher: tap a card underneath to show its barcode. */
export function FavouritesWidget({ shown, cards, width, height, dark }: { shown: LocalCard | null; cards: LocalCard[]; width: number; height: number; dark: boolean }) {
  if (!shown) return <Empty title="No cards yet" hint="Tap to add your first card" p={dark ? DARK : LIGHT} uri="stampcard://new" />;
  return <Wallet shown={shown} cards={cards} width={width} height={height} dark={dark} />;
}
