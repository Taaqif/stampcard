import { cardForeground, BARCODE_2D, expiryStatus, type WalletLayout } from "@stampcard/shared";
import { router } from "expo-router";
import { CalendarClock, Users } from "lucide-react-native";
import { type ReactNode, useEffect, useRef } from "react";
import { View, type ViewStyle } from "react-native";
import Animated, { Easing, interpolate, type SharedValue, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import Sortable from "react-native-sortables";
import type { LocalCard } from "@/lib/cards";
import { fieldIcon } from "@/lib/field-icons";
import { RADIUS, useTheme } from "@/lib/theme";
import { type Corners, measure, type Origin, registerTile, setOrigin, unscale, useOpenCard, type ViewRef } from "@/lib/transition";
import { Barcode } from "./barcode";
import { hexA, PressScale } from "./buttons";
import { CardLogo } from "./card-logo";
import { T } from "./text";

export const TILE_HEIGHT = 144;
/** List rows: the logo column's width (a 2:1 rectangle fills it; circles and squares sit centred). */
const LIST_SLOT = 64;
/** Phone grid (two columns): shorter tiles, smaller logo and name. */
const COMPACT = { height: 116, pad: 12, logoCentered: 44, logoCard: 30, name: 15, gap: 6 };
const REGULAR = { height: TILE_HEIGHT, pad: 14, logoCentered: 56, logoCard: 40, name: 18, gap: 8 };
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
 * The tile's extras (sub line, chips, number, barcode) aren't part of the card that flies back; when it lands
 * they ease in, one after another, instead of popping up. Returns three staggered styles (first, second, third).
 */
function useReveal(hidden: boolean) {
  const p = useSharedValue(1);
  const was = useRef(hidden);
  useEffect(() => {
    if (hidden) p.value = 0;
    else if (was.current) p.value = withTiming(1, { duration: 720, easing: Easing.linear });
    was.current = hidden;
  }, [hidden, p]);
  // Each piece fades in over 45% of the run, ~120 ms after the one before (a short pause after landing first).
  const step = (i: number) => () => {
    "worklet";
    const from = 0.08 + i * 0.17;
    const t = 1 - (1 - interpolate(p.value, [from, from + 0.45], [0, 1], "clamp")) ** 3; // ease out
    return { opacity: t, transform: [{ translateY: (1 - t) * 6 }] };
  };
  return [useAnimatedStyle(step(0)), useAnimatedStyle(step(1)), useAnimatedStyle(step(2))] as const;
}

/**
 * Opens the card, recording where its pieces are so the card screen can grow out of them.
 * `inset` = the tile's border (the measured box sits inside it); `corners` = the tile's own corner radii.
 */
function useOpen(card: LocalCard, corners: Corners, inset: number, nameSize: number, nameLines = 2, nameAlign: "left" | "center" = "left") {
  const box = useRef<ViewRef>(null);
  const logo = useRef<ViewRef>(null);
  const name = useRef<ViewRef>(null);
  const scale = useSharedValue(1);
  const where = async (): Promise<Origin | null> => {
    const [b, l, n] = await Promise.all([measure(box), measure(logo), measure(name)]);
    if (!b) return null;
    // Measured mid press-spring: map everything back to the tile's resting size.
    const s = scale.value;
    const rest = unscale(b, b, s)!;
    return {
      id: card.id,
      box: { x: rest.x - inset, y: rest.y - inset, width: rest.width + inset * 2, height: rest.height + inset * 2 },
      radius: corners,
      logo: unscale(l, b, s),
      name: unscale(n, b, s),
      nameSize,
      nameLines,
      nameAlign,
    };
  };
  // The latest `where` (corners change with the tile's place in a list), for the closing card to find this tile.
  const latest = useRef(where);
  latest.current = where;
  useEffect(() => registerTile(card.id, () => latest.current()), [card.id]);
  const open = async () => {
    // One card at a time: a second tap while one is opening stacked two see-through card screens.
    if (Date.now() - lastOpen < 800) return;
    lastOpen = Date.now();
    setOrigin(await where());
    router.push(`/card/${card.id}`);
  };
  return { box, logo, name, scale, open };
}

let lastOpen = 0;

export function CardTile({
  card,
  layout,
  first,
  last,
  compact,
  sortable,
}: {
  card: LocalCard;
  layout: WalletLayout;
  first?: boolean;
  last?: boolean;
  compact?: boolean;
  /** Inside a drag-to-reorder grid: taps go through Sortable.Touchable, so letting go of a drag doesn't open it. */
  sortable?: boolean;
}) {
  const PressScale = sortable ? SortablePress : PlainPress;
  const z = compact && layout !== "list" ? COMPACT : REGULAR;
  const t = useTheme();
  const fg = cardForeground(card.color, card.textColor);
  const ring = layout !== "list" && t.scheme === "dark" ? 1 : 0;
  const R = layout === "list" ? 28 : RADIUS.tile;
  const corners: Corners =
    layout === "list" ? { tl: first ? R : 0, tr: first ? R : 0, bl: last ? R : 0, br: last ? R : 0 } : { tl: R, tr: R, bl: R, br: R };
  // Names get two lines (long ones were cut off), except under the big centred logo, where there's no room.
  const nameLines = layout === "list" || layout === "card" ? 2 : 1;
  const { box, logo, name, scale, open } = useOpen(card, corners, ring, layout === "list" ? 18 : z.name, nameLines, layout === "list" || layout === "card" ? "left" : "center");
  // While this card is open its copy is on top; hide the tile so its ring/shadow can't peek out around it.
  const hidden = useOpenCard() === card.id;
  const [r0, r1, r2] = useReveal(hidden);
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
        <View ref={box} collapsable={false} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 12, paddingRight: 20, paddingVertical: 16 }}>
          {/* Every row's logo in the same slot (a 2:1 rectangle drawn smaller, to its width), so names line up
              whatever the shapes. */}
          <View style={{ width: LIST_SLOT, alignItems: "center" }}>
            <View ref={logo} collapsable={false}>
              <CardLogo card={card} size={48} rectHeight={LIST_SLOT / 2} />
            </View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View ref={name} collapsable={false} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
              <T weight="extrabold" size={18} color={fg} numberOfLines={nameLines} tight>
                {card.name}
              </T>
            </View>
            <Animated.View style={r0}>
              <SubLine sub={sub} fg={fg} fallback={maskNumber(card.number)} />
            </Animated.View>
          </View>
          <Animated.View style={[{ flexShrink: 0 }, r1]}>
            <RowDetail card={card} fg={fg} />
          </Animated.View>
        </View>
      </PressScale>
    );
  }

  const tileStyle = {
    height: z.height,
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
        <View ref={box} collapsable={false} style={{ flex: 1, padding: z.pad, gap: z.gap }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: compact ? 8 : 12 }}>
            <View ref={logo} collapsable={false}>
              <CardLogo card={card} size={z.logoCard} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View ref={name} collapsable={false} style={{ alignSelf: "flex-start", maxWidth: "100%" }}>
                <T weight="extrabold" size={z.name} color={fg} numberOfLines={nameLines} tight>
                  {card.name}
                </T>
              </View>
              {!card.isOwner && (
                <Animated.View style={r0}>
                  <SubLine sub={{ icon: Users, text: card.ownerName }} fg={fg} />
                </Animated.View>
              )}
            </View>
          </View>
          {(chips.length > 0 || alert) && (
            <Animated.View style={[{ flexDirection: "row", gap: 6, overflow: "hidden" }, r1]}>
              {alert && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(0,0,0,0.25)", borderRadius: 99, paddingHorizontal: compact ? 8 : 10, paddingVertical: 3 }}>
                  <CalendarClock size={12} color="#fff" strokeWidth={2.5} />
                  <T weight="bold" size={12} color="#fff">
                    {compact ? alert.short : alert.label}
                  </T>
                </View>
              )}
              {chips.map((f) => {
                // On compact (phone grid) tiles the label becomes an icon, so the value fits.
                const Icon = compact ? fieldIcon(f.label) : undefined;
                return (
                  <View
                    key={f.label}
                    accessibilityLabel={`${f.label} ${f.value}`}
                    style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: hexA(fg, 0.15), borderRadius: 99, paddingHorizontal: compact ? 8 : 10, paddingVertical: 3, flexShrink: 1 }}
                  >
                    {Icon && <Icon size={12} color={fg} strokeWidth={2.5} style={{ opacity: 0.8 }} />}
                    <T weight="bold" size={12} color={fg} numberOfLines={1} style={{ flexShrink: 1 }}>
                      {!Icon && (
                        <T weight="bold" size={12} color={fg} style={{ opacity: 0.7 }}>
                          {f.label}{" "}
                        </T>
                      )}
                      {f.value}
                    </T>
                  </View>
                );
              })}
            </Animated.View>
          )}
          <Animated.View style={[{ marginTop: "auto", flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: compact ? 8 : 16 }, r2]}>
            <T weight="monoBold" size={compact ? 11 : 12} color={fg} style={{ opacity: 0.8, letterSpacing: compact ? 0.5 : 1 }} numberOfLines={1}>
              {maskNumber(card.number)}
            </T>
            {card.barcodeFormat && (
              <View style={{ opacity: 0.4 }}>
                {is2d ? (
                  <Barcode format={card.barcodeFormat} value={card.number} color={fg} width={compact ? 26 : 32} />
                ) : (
                  <Barcode format={card.barcodeFormat} value={card.number} color={fg} width={compact ? 64 : 150} stretchHeight={compact ? 22 : 28} />
                )}
              </View>
            )}
          </Animated.View>
        </View>
      </PressScale>
    );
  }

  // Centered (default): app-icon style, big logo in the middle and the name underneath.
  return (
    <PressScale scale={scale} onPress={() => void open()} accessibilityRole="button" accessibilityLabel={card.name} style={tileStyle}>
      <View ref={box} collapsable={false} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: z.gap, padding: z.pad }}>
        <View ref={logo} collapsable={false}>
          <CardLogo card={card} size={z.logoCentered} />
        </View>
        <View style={{ alignItems: "center", maxWidth: "100%" }}>
          <View ref={name} collapsable={false} style={{ maxWidth: "100%" }}>
            <T weight="extrabold" size={z.name} color={fg} numberOfLines={1} tight style={{ textAlign: "center" }}>
              {card.name}
            </T>
          </View>
          <Animated.View style={r0}>
            <SubLine sub={sub} fg={fg} center />
          </Animated.View>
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

type PressProps = {
  scale: SharedValue<number>;
  scaleTo?: number;
  onPress: () => void;
  style: ViewStyle;
  children: ReactNode;
  accessibilityRole?: "button";
  accessibilityLabel?: string;
};

function PlainPress({ scale, scaleTo, onPress, style, children, ...a11y }: PressProps) {
  return (
    <PressScale scale={scale} scaleTo={scaleTo} onPress={onPress} style={style} {...a11y}>
      {children}
    </PressScale>
  );
}

/** PressScale's look for a tile in a sortable grid: a tap opens, a long press picks the tile up instead. */
function SortablePress({ scale, scaleTo = 0.97, onPress, style, children, ...a11y }: PressProps) {
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const up = () => {
    scale.value = withSpring(1, { duration: 260, dampingRatio: 0.7 });
  };
  return (
    <Sortable.Touchable
      onTouchesDown={() => {
        scale.value = withSpring(scaleTo, { duration: 180, dampingRatio: 1 });
      }}
      onTouchesUp={up}
      onTap={onPress}
      {...a11y}
    >
      <Animated.View style={[style, a]}>{children}</Animated.View>
    </Sortable.Touchable>
  );
}

/** A list row's detail at a glance (never a secret one): balance, points… first, else any other short value. */
function RowDetail({ card, fg }: { card: LocalCard; fg: string }) {
  const rank = (label: string) => (GLANCE.includes(label) ? GLANCE.indexOf(label) : GLANCE.length);
  const f = card.fields
    .filter((x) => !x.secret && x.value.trim() && x.value.length <= 24)
    .sort((a, b) => rank(a.label) - rank(b.label))[0];
  if (!f) return null;
  const Icon = fieldIcon(f.label);
  return (
    <View
      accessibilityLabel={`${f.label} ${f.value}`}
      style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: hexA(fg, 0.15), borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4, maxWidth: 130, flexShrink: 0 }}
    >
      {Icon ? (
        <Icon size={13} color={fg} strokeWidth={2.5} style={{ opacity: 0.8 }} />
      ) : (
        <T weight="bold" size={12} color={fg} style={{ opacity: 0.7 }}>
          {f.label}
        </T>
      )}
      <T weight="bold" size={13} color={fg} numberOfLines={1} style={{ flexShrink: 1 }}>
        {f.value}
      </T>
    </View>
  );
}
