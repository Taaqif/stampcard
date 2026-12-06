import { BARCODE_2D, formatCardNumber, readableOn } from "@stampcard/shared";
import { FlexWidget, ImageWidget, ListWidget, SvgWidget, TextWidget } from "react-native-android-widget";
import type { HexColor } from "react-native-android-widget/lib/typescript/widgets/utils/style.props";
import { digitsInBarcode, renderBarcode } from "@/lib/barcode";
import type { LocalCard } from "@/lib/cards";
import { logoDataUri, stampSvg } from "../data";

/** Widgets use the same Geist files as the app (copied into the APK by the widget config plugin). */
const F = { bold: "Geist-Bold", black: "Geist-Black", mono: "GeistMono-Bold" };
const hex = (c: string) => c as HexColor;
const open = (id: string) => ({ clickAction: "OPEN_URI" as const, clickActionData: { uri: `stampcard://card/${id}` } });

function Logo({ card, size }: { card: LocalCard; size: number }) {
  const fg = readableOn(card.color);
  const uri = logoDataUri(card);
  if (uri) {
    return (
      <FlexWidget style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#ffffff", overflow: "hidden" }}>
        <ImageWidget image={uri} imageWidth={size} imageHeight={size} radius={size / 2} resizeMode="cover" />
      </FlexWidget>
    );
  }
  return (
    <FlexWidget
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: hex(fg), alignItems: "center", justifyContent: "center" }}
    >
      <TextWidget text={card.name.trim().charAt(0).toUpperCase() || "?"} style={{ fontSize: size * 0.42, fontFamily: F.black, color: hex(fg) }} />
    </FlexWidget>
  );
}

/**
 * One card, ready to scan: its colour, logo and name, and the barcode on white when there's room.
 * Tap opens the card in the app (full checkout view, brightness up).
 */
export function CardWidget({ card, width, height }: { card: LocalCard | null; width: number; height: number }) {
  if (!card) {
    return (
      <FlexWidget
        clickAction="OPEN_APP"
        style={{ width: "match_parent", height: "match_parent", backgroundColor: "#171717", borderRadius: 28, alignItems: "center", justifyContent: "center", padding: 16 }}
      >
        <SvgWidget svg={stampSvg("#ffffff")} style={{ width: 40, height: 40 }} />
        <TextWidget text="No card chosen" style={{ fontSize: 15, fontFamily: F.bold, color: "#ffffff", marginTop: 8 }} />
        <TextWidget text="Hold the widget, then tap Settings to pick one" style={{ fontSize: 12, fontFamily: F.bold, color: "#a1a1a1", marginTop: 2, textAlign: "center" }} />
      </FlexWidget>
    );
  }
  const fg = readableOn(card.color);
  const pad = 14;
  const headerH = 40;
  const room = height - pad * 2 - headerH - 8;
  const showCode = !!card.barcodeFormat && room >= 56;
  const number = formatCardNumber(card.number, card.barcodeFormat);
  let code: { svg: string; w: number; h: number } | null = null;
  if (showCode && card.barcodeFormat) {
    const r = renderBarcode(card.barcodeFormat, card.number, { retailText: true });
    if (!("error" in r)) {
      const maxW = width - pad * 2 - 20;
      const maxH = room - 16 - (digitsInBarcode(card.barcodeFormat, card.number) || BARCODE_2D.has(card.barcodeFormat) ? 0 : 18);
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
      accessibilityLabel={`${card.name} card`}
      style={{ width: "match_parent", height: "match_parent", backgroundColor: hex(card.color), borderRadius: 28, padding: pad, flexDirection: "column" }}
    >
      <FlexWidget style={{ flexDirection: "row", alignItems: "center", height: headerH, width: "match_parent" }}>
        <Logo card={card} size={36} />
        <TextWidget
          text={card.name}
          maxLines={1}
          truncate="END"
          style={{ fontSize: 18, fontFamily: F.black, color: hex(fg), marginLeft: 10, letterSpacing: -0.04 }}
        />
      </FlexWidget>
      {code ? (
        <FlexWidget
          style={{ marginTop: 8, flex: 1, width: "match_parent", backgroundColor: "#ffffff", borderRadius: 18, alignItems: "center", justifyContent: "center", padding: 8 }}
        >
          <SvgWidget svg={code.svg} style={{ width: code.w, height: code.h }} />
          {!digitsInBarcode(card.barcodeFormat, card.number) && !BARCODE_2D.has(card.barcodeFormat!) && (
            <TextWidget text={number} maxLines={1} style={{ fontSize: 13, fontFamily: F.mono, color: "#0a0a0a", marginTop: 2, letterSpacing: 0.08 }} />
          )}
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flex: 1, justifyContent: "flex-end", width: "match_parent" }}>
          <TextWidget text={number} maxLines={1} truncate="END" style={{ fontSize: 16, fontFamily: F.mono, color: hex(fg), letterSpacing: 0.06 }} />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

/** Favourite cards as coloured rows; each opens its card. Header: brand mark, title and a quick "add" button. */
export function FavouritesWidget({ cards, favourites, dark }: { cards: LocalCard[]; favourites: boolean; dark: boolean }) {
  const bg = dark ? "#171717" : "#ffffff";
  const fg = dark ? "#fafafa" : "#0a0a0a";
  const muted = dark ? "#a1a1a1" : "#737373";
  return (
    <FlexWidget style={{ width: "match_parent", height: "match_parent", backgroundColor: hex(bg), borderRadius: 28, padding: 12, flexDirection: "column" }}>
      <FlexWidget style={{ flexDirection: "row", alignItems: "center", width: "match_parent", height: 40, paddingHorizontal: 4 }}>
        <FlexWidget clickAction="OPEN_APP" style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          <SvgWidget svg={stampSvg(dark ? "#ffffff" : "#0F1115")} style={{ width: 28, height: 28 }} />
          <TextWidget text={favourites ? "Favourites" : "Stamp Card"} style={{ fontSize: 18, fontFamily: F.black, color: hex(fg), marginLeft: 8, letterSpacing: -0.04 }} />
        </FlexWidget>
        <FlexWidget
          clickAction="OPEN_URI"
          clickActionData={{ uri: "stampcard://new" }}
          accessibilityLabel="Add card"
          style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: hex(dark ? "#e5e5e5" : "#171717"), alignItems: "center", justifyContent: "center" }}
        >
          <TextWidget text="+" style={{ fontSize: 22, fontFamily: F.bold, color: hex(dark ? "#171717" : "#fafafa") }} />
        </FlexWidget>
      </FlexWidget>
      {cards.length === 0 ? (
        <FlexWidget clickAction="OPEN_APP" style={{ flex: 1, width: "match_parent", alignItems: "center", justifyContent: "center" }}>
          <TextWidget text="No cards yet — tap to add one" style={{ fontSize: 14, fontFamily: F.bold, color: hex(muted) }} />
        </FlexWidget>
      ) : (
        <ListWidget style={{ height: "match_parent", width: "match_parent", marginTop: 6 }}>
          {cards.map((c) => (
            <FlexWidget key={c.id} style={{ width: "match_parent", paddingVertical: 3 }}>
              <FlexWidget
                {...open(c.id)}
                accessibilityLabel={c.name}
                style={{ width: "match_parent", height: 56, backgroundColor: hex(c.color), borderRadius: 18, flexDirection: "row", alignItems: "center", paddingHorizontal: 12 }}
              >
                <Logo card={c} size={34} />
                <TextWidget
                  text={c.name}
                  maxLines={1}
                  truncate="END"
                  style={{ fontSize: 16, fontFamily: F.black, color: hex(readableOn(c.color)), marginLeft: 10, letterSpacing: -0.03 }}
                />
              </FlexWidget>
            </FlexWidget>
          ))}
        </ListWidget>
      )}
    </FlexWidget>
  );
}
