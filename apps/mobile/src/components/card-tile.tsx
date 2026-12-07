import { BARCODE_2D, expiryStatus, readableOn, type WalletLayout } from "@stampcard/shared";
import { router } from "expo-router";
import { CalendarClock, Users } from "lucide-react-native";
import { useRef } from "react";
import { View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import type { LocalCard } from "@/lib/cards";
import { RADIUS, useTheme } from "@/lib/theme";
import { type Corners, measure, setOrigin, unscale, useOpenCard, type ViewRef } from "@/lib/transition";
import { Barcode } from "./barcode";
import { hexA, PressScale } from "./buttons";
import { CardLogo } from "./card-logo";
import { T } from "./text";

export const TILE_HEIGHT = 144;
const GLANCE = ["Balance", "Points", "Tier", "Stamps"];
const maskNumber = (n: string) => (n.length > 6 ? `•••• ${n.slice(-4)}` : n);

/** Expiry warning beats "shared by"; otherwise nothing (or a masked number). */
function subtitle(card: LocalCard) {
  const expiry = expiryStatus(card.expiresOn);
  if (expiry && expiry.state !== "ok") return { icon: CalendarClock, text: expiry.label };
  if (!card.isOwner) return { icon: Users, text: card.ownerName };
  return null;
}

/**
 * Opens the card, recording where its pieces are so the card screen can grow out of them.
 * `inset` = the tile's border (the measured box sits inside it); `corners` = the tile's own corner radii.
 */
function useOpen(card: LocalCard, corners: Corners, inset: number) {
  const box = useRef<ViewRef>(null);
  const logo = useRef<ViewRef>(null);
  const name = useRef<ViewRef>(null);
  const scale = useSharedValue(1);
  const open = async () => {
    const [b, l, n] = await Promise.all([measure(box), measure(logo), measure(name)]);
    if (!b) {
      setOrigin(null);
    } else {
      // Measured mid press-spring: map everything back to the tile's resting size.
      const s = scale.value;
      const rest = unscale(b, b, s)!;
      setOrigin({
        id: card.id,
        box: { x: rest.x - inset, y: rest.y - inset, width: rest.width + inset * 2, height: rest.height + inset * 2 },
        radius: corners,
        logo: unscale(l, b, s),
        name: unscale(n, b, s),
        nameSize: 18,
      });
    }
    router.push(`/card/${card.id}`);
  };
  return { box, logo, name, scale, open };
}

export function CardTile({ card, layout, first, last }: { card: LocalCard; layout: WalletLayout; first?: boolean; last?: boolean }) {
  const t = useTheme();
  const fg = readableOn(card.color);
  const ring = layout !== "list" && t.scheme === "dark" ? 1 : 0;
  const R = layout === "list" ? 28 : RADIUS.tile;
  const corners: Corners =
    layout === "list" ? { tl: first ? R : 0, tr: first ? R : 0, bl: last ? R : 0, br: last ? R : 0 } : { tl: R, tr: R, bl: R, br: R };
  const { box, logo, name, scale, open } = useOpen(card, corners, ring);
  // While this card is open its copy is on top; hide the tile so its ring/shadow can't peek out around it.
  const hidden = useOpenCard() === card.id;
  const sub = subtitle(card);

  if (layout === "list") {
    return (
      <PressScale
        scaleTo={0.985}
        scale={scale}
        onPress={() => void open()}
        accessibilityRole="button"
        accessibilityLabel={card.name}
        style={{
          backgroundColor: card.color,
          borderTopLeftRadius: first ? 28 : 0,
          borderTopRightRadius: first ? 28 : 0,
          borderBottomLeftRadius: last ? 28 : 0,
          borderBottomRightRadius: last ? 28 : 0,
          borderBottomWidth: last ? 0 : t.scheme === "dark" ? 1 : 0,
          borderColor: "rgba(255,255,255,0.06)",
          opacity: hidden ? 0 : 1,
        }}
      >
        <View ref={box} collapsable={false} style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 20, paddingVertical: 16 }}>
          <View ref={logo} collapsable={false}>
            <CardLogo card={card} size={48} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View ref={name} collapsable={false} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
              <T weight="extrabold" size={18} color={fg} numberOfLines={1} tight>
                {card.name}
              </T>
            </View>
            <SubLine sub={sub} fg={fg} fallback={maskNumber(card.number)} />
          </View>
        </View>
      </PressScale>
    );
  }

  const tileStyle = {
    height: TILE_HEIGHT,
    borderRadius: RADIUS.tile,
    backgroundColor: card.color,
    overflow: "hidden" as const,
    // Near-black cards would melt into a dark page: a faint ring (web: dark:ring-white/10).
    borderWidth: t.scheme === "dark" ? 1 : 0,
    borderColor: t.tileRing,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: hidden ? 0 : 3,
    opacity: hidden ? 0 : 1,
  };

  if (layout === "card") {
    const expiry = expiryStatus(card.expiresOn);
    const alert = expiry && expiry.state !== "ok" ? expiry : null;
    const chips = card.fields.filter((f) => !f.secret && f.value && GLANCE.includes(f.label)).slice(0, alert ? 1 : 2);
    const is2d = !!card.barcodeFormat && BARCODE_2D.has(card.barcodeFormat);
    return (
      <PressScale scale={scale} onPress={() => void open()} accessibilityRole="button" accessibilityLabel={card.name} style={tileStyle}>
        <View ref={box} collapsable={false} style={{ flex: 1, padding: 14, gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View ref={logo} collapsable={false}>
              <CardLogo card={card} size={40} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View ref={name} collapsable={false} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
                <T weight="extrabold" size={18} color={fg} numberOfLines={1} tight>
                  {card.name}
                </T>
              </View>
              {!card.isOwner && <SubLine sub={{ icon: Users, text: card.ownerName }} fg={fg} />}
            </View>
          </View>
          {(chips.length > 0 || alert) && (
            <View style={{ flexDirection: "row", gap: 6, overflow: "hidden" }}>
              {alert && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,0,0,0.25)", borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}>
                  <CalendarClock size={12} color="#fff" strokeWidth={2.5} />
                  <T weight="bold" size={12} color="#fff">
                    {alert.label}
                  </T>
                </View>
              )}
              {chips.map((f) => (
                <View key={f.label} style={{ backgroundColor: hexA(fg, 0.15), borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3, flexShrink: 1 }}>
                  <T weight="bold" size={12} color={fg} numberOfLines={1}>
                    <T weight="bold" size={12} color={fg} style={{ opacity: 0.7 }}>
                      {f.label}
                    </T>{" "}
                    {f.value}
                  </T>
                </View>
              ))}
            </View>
          )}
          <View style={{ marginTop: "auto", flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 16 }}>
            <T weight="monoBold" size={12} color={fg} style={{ opacity: 0.8, letterSpacing: 1 }}>
              {maskNumber(card.number)}
            </T>
            {card.barcodeFormat && (
              <View style={{ opacity: 0.4 }}>
                {is2d ? (
                  <Barcode format={card.barcodeFormat} value={card.number} color={fg} width={32} />
                ) : (
                  <Barcode format={card.barcodeFormat} value={card.number} color={fg} width={150} stretchHeight={28} />
                )}
              </View>
            )}
          </View>
        </View>
      </PressScale>
    );
  }

  // Centered (default): app-icon style, big logo in the middle and the name underneath.
  return (
    <PressScale scale={scale} onPress={() => void open()} accessibilityRole="button" accessibilityLabel={card.name} style={tileStyle}>
      <View ref={box} collapsable={false} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 14 }}>
        <View ref={logo} collapsable={false}>
          <CardLogo card={card} size={56} />
        </View>
        <View style={{ alignItems: "center", maxWidth: "100%" }}>
          <View ref={name} collapsable={false} style={{ maxWidth: "100%" }}>
            <T weight="extrabold" size={18} color={fg} numberOfLines={1} tight style={{ textAlign: "center" }}>
              {card.name}
            </T>
          </View>
          <SubLine sub={sub} fg={fg} center />
        </View>
      </View>
    </PressScale>
  );
}

function SubLine({
  sub,
  fg,
  center,
  fallback,
}: {
  sub: { icon: typeof Users; text: string } | null;
  fg: string;
  center?: boolean;
  fallback?: string;
}) {
  if (!sub && !fallback) return null;
  const Icon = sub?.icon;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, justifyContent: center ? "center" : "flex-start", opacity: 0.8 }}>
      {Icon && <Icon size={12} color={fg} strokeWidth={2.5} />}
      <T weight={sub ? "semibold" : "monoBold"} size={12} color={fg} numberOfLines={1}>
        {sub?.text ?? fallback}
      </T>
    </View>
  );
}
