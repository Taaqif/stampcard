import { BARCODE_LABELS, formatCardNumber, readableOn } from "@stampcard/shared";
import * as Brightness from "expo-brightness";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useKeepAwake } from "expo-keep-awake";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { ArrowLeft, ChevronDown, Copy, Expand, Globe, Pencil, Share as ShareIcon, Star, Sun, Users } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Platform, Pressable, ScrollView, Share, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Barcode } from "@/components/barcode";
import { CircleButton } from "@/components/buttons";
import { CardDetails } from "@/components/card-details";
import { CardLogo } from "@/components/card-logo";
import { T } from "@/components/text";
import { digitsInBarcode } from "@/lib/barcode";
import { markUsed, toggleFavorite, useCard } from "@/lib/cards";
import { RADIUS } from "@/lib/theme";
import { measure, peekOrigin, type Rect, type ViewRef } from "@/lib/transition";

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const OPEN_MS = 420;
const CLOSE_MS = 340;
const LOGO = 64;
const TITLE = 32;

/** Checkout view: the card's colour fills the screen, big barcode on white, screen bright and awake. */
export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const card = useCard(id);
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const origin = useRef(peekOrigin(id)).current;
  useKeepAwake();

  // 0 = still the wallet tile, 1 = the open card.
  const p = useSharedValue(0);
  const [target, setTarget] = useState<{ logo: Rect | null; name: Rect | null } | null>(null);
  const logoRef = useRef<ViewRef>(null);
  const nameRef = useRef<ViewRef>(null);
  const closing = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Brightness up while the card is open (Android: this screen only; restored when it closes).
  useEffect(() => {
    let before: number | null = null;
    void (async () => {
      try {
        before = await Brightness.getBrightnessAsync();
        await Brightness.setBrightnessAsync(1);
      } catch {
        /* not available */
      }
    })();
    return () => {
      // Android: drop this screen's override (back to the system level); iOS: put the old level back.
      if (Platform.OS === "android") void Brightness.restoreSystemBrightnessAsync().catch(() => {});
      else if (before !== null) void Brightness.setBrightnessAsync(before).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (id) markUsed(id);
  }, [id]);

  // Measure where the logo and title land, then run the morph from the tile.
  const onContentLayout = useCallback(async () => {
    if (target) return;
    const [logo, name] = await Promise.all([measure(logoRef), measure(nameRef)]);
    setTarget({ logo, name });
    p.value = withTiming(1, { duration: origin ? OPEN_MS : 320, easing: EASE });
  }, [target, p, origin]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const done = () => (router.canGoBack() ? router.back() : router.replace("/"));
    p.value = withTiming(0, { duration: CLOSE_MS, easing: EASE }, (fin) => fin && runOnJS(done)());
  }, [origin, p]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (fullscreen) setFullscreen(false);
      else close();
      return true;
    });
    return () => sub.remove();
  }, [close, fullscreen]);

  // ---- animated pieces ----
  const box = origin?.box ?? { x: 0, y: H, width: W, height: H };
  const surface = useAnimatedStyle(() => ({
    left: interpolate(p.value, [0, 1], [box.x, 0]),
    top: interpolate(p.value, [0, 1], [box.y, 0]),
    width: interpolate(p.value, [0, 1], [box.width, W]),
    height: interpolate(p.value, [0, 1], [box.height, H]),
    borderRadius: interpolate(p.value, [0, 1], [origin?.radius ?? 0, 0]),
    opacity: origin ? 1 : interpolate(p.value, [0, 0.4], [0, 1], "clamp"),
  }));
  // `ratio` = start size / end size (logo: diameters; title: font sizes, since the title may wrap onto two lines).
  const morph = (from: Rect | null | undefined, to: Rect | null | undefined, ratio: number) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedStyle(() => {
      if (!from || !to) return { opacity: target ? 1 : 0 };
      const s = interpolate(p.value, [0, 1], [ratio, 1]);
      // Scale around the top-left corner so text lands exactly where it starts and ends (no drift to the edge).
      return {
        opacity: 1,
        transform: [
          { translateX: interpolate(p.value, [0, 1], [from.x - to.x, 0]) - (to.width * (1 - s)) / 2 },
          { translateY: interpolate(p.value, [0, 1], [from.y - to.y, 0]) - (to.height * (1 - s)) / 2 },
          { scale: s },
        ],
      };
    });
  const logoStyle = morph(origin?.logo, target?.logo, (origin?.logo?.width ?? LOGO) / LOGO);
  const nameStyle = morph(origin?.name, target?.name, (origin?.nameSize ?? TITLE) / TITLE);
  const controls = useFadeUp(p, 0.45, 16);
  const panel = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0.25, 0.7], [0, 1], "clamp"),
    transform: [{ translateY: interpolate(p.value, [0, 1], [H * 0.25, 0]) }],
  }));

  if (!card) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, backgroundColor: "#0a0a0a" }}>
        <T weight="black" size={24} color="#fff">
          Card not found.
        </T>
        <Pressable onPress={() => router.replace("/")}>
          <T weight="bold" color="#fff">
            Back to wallet
          </T>
        </Pressable>
      </View>
    );
  }

  const fg = readableOn(card.color);
  const showDigits = !digitsInBarcode(card.barcodeFormat, card.number);
  const pretty = formatCardNumber(card.number, card.barcodeFormat);
  const copy = async () => {
    await Clipboard.setStringAsync(card.number);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };
  const share = () => void Share.share({ title: card.name, message: `${card.name}\n${pretty}` });
  const codeWidth = Math.min(W - 48, 420);

  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={fg === "#ffffff" ? "light" : "dark"} />
      {/* The coloured box that grows out of the wallet tile. */}
      <Animated.View style={[{ position: "absolute", backgroundColor: card.color, overflow: "hidden" }, surface]} />

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
        overScrollMode="never"
        onLayout={() => void onContentLayout()}
      >
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 28 }}>
          <Animated.View style={[{ flexDirection: "row", justifyContent: "space-between", marginBottom: 20 }, controls]}>
            <CircleButton icon={ArrowLeft} color={fg} label="Back" onPress={close} />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <CircleButton icon={ShareIcon} color={fg} label="Share card" onPress={share} />
              <CircleButton
                icon={Star}
                color={fg}
                filled={card.favorite}
                label={card.favorite ? "Unfavourite" : "Favourite"}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  toggleFavorite(card);
                }}
              />
              {card.isOwner && <CircleButton icon={Pencil} color={fg} label="Edit card" onPress={() => router.push(`/card/${card.id}/edit`)} />}
            </View>
          </Animated.View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <Animated.View ref={logoRef} collapsable={false} style={logoStyle}>
              <CardLogo card={card} size={LOGO} />
            </Animated.View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Animated.View ref={nameRef} collapsable={false} style={[{ alignSelf: "flex-start", maxWidth: "100%" }, nameStyle]}>
                <T weight="black" size={TITLE} tight color={fg} numberOfLines={2}>
                  {card.name}
                </T>
              </Animated.View>
              {!card.isOwner && (
                <Animated.View style={[{ flexDirection: "row", alignItems: "center", gap: 6, opacity: 0.75 }, controls]}>
                  <Users size={14} color={fg} />
                  <T weight="semibold" size={14} color={fg}>
                    Shared by {card.ownerName}
                  </T>
                </Animated.View>
              )}
            </View>
          </View>
        </View>

        <Animated.View style={[{ flex: 1, backgroundColor: "#fff", borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, paddingTop: 28, paddingHorizontal: 20, paddingBottom: insets.bottom + 32, minHeight: H * 0.6 }, panel]}>
          {card.barcodeFormat ? (
            <Pressable onPress={() => setFullscreen(true)} style={{ alignItems: "center" }} accessibilityLabel="Show barcode full screen">
              <Barcode format={card.barcodeFormat} value={card.number} retailText width={codeWidth} maxHeight={H * 0.42} />
            </Pressable>
          ) : (
            <T weight="semibold" size={14} color="#737373" style={{ textAlign: "center", paddingVertical: 24 }}>
              No barcode — show this number at the till
            </T>
          )}

          {showDigits && (
            <Pressable onPress={() => void copy()} style={{ marginTop: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 8 }}>
              <T weight="monoBold" size={24} color="#0a0a0a" style={{ letterSpacing: 2, textAlign: "center", flexShrink: 1 }}>
                {pretty}
              </T>
              <Copy size={16} color="#a3a3a3" />
            </Pressable>
          )}

          <View style={{ marginTop: 24, flexDirection: "row", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
            {card.barcodeFormat && <PillButton icon={Expand} title="Full screen" onPress={() => setFullscreen(true)} />}
            {!showDigits && <PillButton icon={Copy} title="Copy number" onPress={() => void copy()} />}
          </View>
          <View style={{ marginTop: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <Sun size={14} color="#a3a3a3" />
            <T weight="medium" size={12} color="#a3a3a3">
              Screen brightness is turned up for scanners
            </T>
          </View>

          <CardDetails card={card} />

          {card.notes !== "" && (
            <View style={{ marginTop: 24, backgroundColor: "#f5f5f5", borderRadius: 18, padding: 16 }}>
              <T weight="extrabold" size={11} color="#737373" style={{ letterSpacing: 2, textTransform: "uppercase", marginBottom: 4 }}>
                Notes
              </T>
              <T size={14} color="#0a0a0a">
                {card.notes}
              </T>
            </View>
          )}

          <MoreInfo card={card} />
        </Animated.View>
      </ScrollView>

      {fullscreen && card.barcodeFormat && (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={{ position: "absolute", inset: 0, backgroundColor: "#fff" }}>
          <Pressable onPress={() => setFullscreen(false)} style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }} accessibilityLabel="Close full screen">
            {/* Linear codes turn sideways to use the long edge, like holding a card up to the scanner. */}
            <FullCode format={card.barcodeFormat} value={card.number} pretty={showDigits ? pretty : null} W={W} H={H} />
            <T weight="semibold" size={13} color="#a3a3a3" style={{ position: "absolute", bottom: insets.bottom + 24 }}>
              Tap to close
            </T>
          </Pressable>
        </Animated.View>
      )}
    </View>
  );
}

function FullCode({ format, value, pretty, W, H }: { format: NonNullable<ReturnType<typeof useCard>>["barcodeFormat"] & string; value: string; pretty: string | null; W: number; H: number }) {
  const square = format === "QR_CODE" || format === "AZTEC" || format === "DATA_MATRIX";
  if (square) {
    return (
      <View style={{ alignItems: "center", gap: 20 }}>
        <Barcode format={format} value={value} width={Math.min(W, H) - 48} retailText />
        {pretty && (
          <T weight="monoBold" size={26} color="#0a0a0a" style={{ letterSpacing: 2 }}>
            {pretty}
          </T>
        )}
      </View>
    );
  }
  const long = H - 160;
  return (
    <View style={{ width: long, alignItems: "center", gap: 16, transform: [{ rotate: "90deg" }] }}>
      <Barcode format={format} value={value} width={long} maxHeight={W - 120} retailText />
      {pretty && (
        <T weight="monoBold" size={28} color="#0a0a0a" style={{ letterSpacing: 3 }}>
          {pretty}
        </T>
      )}
    </View>
  );
}

function PillButton({ icon: Icon, title, onPress }: { icon: typeof Copy; title: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, height: 40, paddingHorizontal: 16, borderRadius: 99, borderWidth: 1, borderColor: "#e5e5e5", backgroundColor: pressed ? "#f5f5f5" : "#fff" })}
    >
      <Icon size={16} color="#171717" strokeWidth={2.5} />
      <T weight="bold" size={14} color="#171717">
        {title}
      </T>
    </Pressable>
  );
}

function MoreInfo({ card }: { card: NonNullable<ReturnType<typeof useCard>> }) {
  const [open, setOpen] = useState(false);
  const row = (label: string, value: React.ReactNode) => (
    <View key={label} style={{ flexDirection: "row", justifyContent: "space-between", gap: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: "#f5f5f5" }}>
      <T size={14} color="#737373">
        {label}
      </T>
      {typeof value === "string" ? (
        <T weight="semibold" size={14} color="#171717" style={{ textAlign: "right", flexShrink: 1 }}>
          {value}
        </T>
      ) : (
        value
      )}
    </View>
  );
  const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  return (
    <View style={{ marginTop: 24, borderRadius: 18, borderWidth: 1, borderColor: "#e5e5e5", paddingHorizontal: 16 }}>
      <Pressable onPress={() => setOpen(!open)} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 16 }}>
        <T weight="bold" size={15} color="#171717">
          More info
        </T>
        <ChevronDown size={18} color="#737373" style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }} />
      </Pressable>
      {open && (
        <Animated.View entering={FadeIn.duration(180)} style={{ paddingBottom: 8 }}>
          {row("Barcode type", card.barcodeFormat ? BARCODE_LABELS[card.barcodeFormat] : "None (number only)")}
          {card.website !== "" &&
            row(
              "Website",
              <Pressable
                onPress={() => void Linking.openURL(/^https?:\/\//i.test(card.website) ? card.website : `https://${card.website}`)}
                style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}
              >
                <Globe size={14} color="#171717" />
                <T weight="semibold" size={14} color="#171717" numberOfLines={1}>
                  {card.website.replace(/^https?:\/\//i, "").replace(/\/$/, "")}
                </T>
              </Pressable>,
            )}
          {row("Owner", card.isOwner ? "You" : card.ownerName)}
          {row("Added", date(card.createdAt))}
          {card.lastUsedAt && row("Last used", date(card.lastUsedAt))}
        </Animated.View>
      )}
    </View>
  );
}

/** Header bits fade up into place once the card has mostly grown (web: controls fade up). */
function useFadeUp(p: SharedValue<number>, start: number, dy: number) {
  return useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [start, 1], [0, 1], "clamp"),
    transform: [{ translateY: interpolate(p.value, [start, 1], [dy, 0], "clamp") }],
  }));
}
