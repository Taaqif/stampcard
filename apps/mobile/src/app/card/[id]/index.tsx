import { cardForeground, BARCODE_LABELS, formatCardNumber, RECT_RATIO, resolveLogoShape } from "@stampcard/shared";
import * as Brightness from "expo-brightness";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useKeepAwake } from "expo-keep-awake";
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Archive, ArchiveRestore, ArrowLeft, ChevronDown, Copy, Eye, Globe, Home, Pencil, Share as ShareIcon, Star, Sun, Tag, UserPlus, Users } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Linking, Platform, Pressable, Share, useWindowDimensions, View } from "react-native";
import { GestureDetector, ScrollView, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeIn,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Barcode } from "@/components/barcode";
import { CircleButton } from "@/components/buttons";
import { CardDetails } from "@/components/card-details";
import { CardLogo, knownLogoRatio } from "@/components/card-logo";
import { BarLogo, PinnedBar, useBarHeight } from "@/components/pinned-bar";
import { T } from "@/components/text";
import { canEditCard, markUsed, setArchived, toggleFavorite, useCard } from "@/lib/cards";
import { useSharingAvailable } from "@/lib/sharing";
import { can } from "@/lib/settings";
import { RADIUS } from "@/lib/theme";
import { measure, peekOrigin, type Rect, remeasureTile, setOpenCard, type ViewRef } from "@/lib/transition";

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const OPEN_MS = 280;
const CLOSE_MS = 220;
const LOGO = 64;
const TITLE = 32;
/** Gesture handler's ScrollView (it works with the swipe-to-dismiss pan), with scroll events on the UI thread. */
const AnimatedScrollView = Animated.createAnimatedComponent(ScrollView);

/** Checkout view: the card's colour fills the screen, big barcode on white, screen bright and awake. */
export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const card = useCard(id);
  const sharing = useSharingAvailable();
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The tile it grew from. Measured again on close: the tile may have moved meanwhile (favourited, re-sorted).
  const [origin, setOriginNow] = useState(() => peekOrigin(id));
  const hasOrigin = !!origin;
  useKeepAwake();

  // 0 = still the wallet tile, 1 = the open card.
  const p = useSharedValue(0);
  const [target, setTarget] = useState<{ logo: Rect | null; name: Rect | null } | null>(null);
  const logoRef = useRef<ViewRef>(null);
  const nameRef = useRef<ViewRef>(null);
  const closing = useRef(false);
  /** Closing: from now on taps go to the screen underneath, even if this one is slow to go (or never does). */
  const [leaving, setLeaving] = useState(false);
  /** Back on its tile: nothing of this screen is drawn any more. */
  const [gone, setGone] = useState(false);
  /** Still on screen: nothing (a late measurement, the close timer) touches the screen once it has gone. */
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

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

  // Opened from a widget or a link over other screens (another card, settings…): closing goes straight home, not
  // back through them. (No stack reset on arrival: resetting react-native-screens' stack while this screen is still
  // being added crashed Android with "Fragment already added".)
  const navigation = useNavigation();
  const leave = useCallback(() => {
    const st = (navigation as unknown as { getState(): { routes: unknown[] } | undefined }).getState();
    if (!origin && st && st.routes.length > 2) router.dismissTo("/");
    else if (router.canGoBack()) router.back();
    else router.replace("/");
  }, [navigation, origin]);

  // Measure where the logo and title land, then run the morph from the tile. Measured again whenever either moves
  // (a wide logo widens once its image has loaded, which pushes the name along): the morph always ends exactly
  // where they sit, not where they first appeared.
  const started = useRef(false);
  const onContentLayout = useCallback(async () => {
    const [logo, name] = await Promise.all([measure(logoRef), measure(nameRef)]);
    if (!mounted.current) return;
    // Only with the header at rest (not scrolled under or pulled): its own transform would skew the reading.
    if (closing.current || (started.current && (scrollY.value > 0.5 || pull.value > 0.5))) return;
    setTarget((t) => (t && same(t.logo, logo) && same(t.name, name) ? t : { logo, name }));
    if (started.current) return;
    started.current = true;
    p.value = withTiming(1, { duration: origin ? OPEN_MS : 230, easing: EASE });
  }, [p, origin]);
  // The card shows even if the measuring never answers: an opening card stuck at nothing would be an invisible
  // screen over the wallet, swallowing every tap.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!mounted.current || started.current || closing.current) return;
      started.current = true;
      p.value = withTiming(1, { duration: 230, easing: EASE });
    }, 700);
    return () => clearTimeout(timer);
  }, [p]);

  // Swipe down to dismiss: how far the card has been pulled down (already rubber-banded), and the scroll position
  // (a pull only starts with the content scrolled to the top).
  const pull = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const fromTop = useSharedValue(false);
  const armed = useSharedValue(false);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  // Layout: the bar of actions is pinned at the top; the logo and name sit still under it, and the white panel
  // scrolls up over them until it tucks in under the bar. `headH` is the logo-and-name block's measured height.
  const barH = useBarHeight();
  const [headH, setHeadH] = useState(LOGO);
  const headTop = barH + 10;
  const spacer = headTop + headH + 28;
  /** Scrolled this far, the panel's top meets the bar. */
  const collapse = spacer - barH;

  const close = useCallback(() => {
    // Only the card in front closes (never one under the edit screen).
    if (closing.current || !navigation.isFocused()) return;
    closing.current = true;
    setLeaving(true);
    // Whatever happens to the animation or the navigation below, the screen goes: if it's still here (and still in
    // front) well after it should have left, go home directly. Never once another screen is in front: that would
    // close it instead.
    setTimeout(() => {
      if (!mounted.current || !navigation.isFocused()) return;
      if (router.canDismiss()) router.dismissTo("/");
      else router.replace("/");
    }, CLOSE_MS + 1200);
    let shrunk = false;
    const shrink = () => {
      if (shrunk) return;
      shrunk = true;
      // From a pull: let go of it in step with the card shrinking back to its tile.
      pull.value = withTiming(0, { duration: CLOSE_MS, easing: EASE });
      p.value = withTiming(0, { duration: CLOSE_MS, easing: EASE });
      // Leave on a plain timer once the shrink has run. Not from the animation's finish callback: that runs on the UI
      // thread, also when an animation is cancelled (as the screen is torn down), and calling into navigation from
      // there, at that moment, is what Android was crashing on. Nothing touches this screen after it has gone.
      setTimeout(() => {
        if (!mounted.current || !navigation.isFocused()) return;
        // Shrunk back onto its tile: show the real tile (its number, barcode and chips ease in) and drop this copy now,
        // rather than when the screen is finally removed, which on Android can lag and left the copy (logo and name
        // only) standing in for the tile.
        setOpenCard(null);
        setGone(true);
        leave();
      }, CLOSE_MS + 16);
    };
    if (!origin) return shrink();
    // Back to where the tile is now. Gone from the list, or scrolled out of sight: close like a card opened from a
    // widget (slide away) rather than flying to a stale spot.
    void remeasureTile(id).then((now) => {
      if (!mounted.current) return;
      const seen = !!now && now.box.width > 0 && now.box.y + now.box.height > 0 && now.box.y < H;
      if (seen && same(now.box, origin.box) && now.radius.tl === origin.radius.tl && now.radius.bl === origin.radius.bl) return shrink();
      setOriginNow(seen ? now : null);
      // Let the new end point reach the animated styles before shrinking towards it.
      requestAnimationFrame(() => requestAnimationFrame(shrink));
      setTimeout(shrink, 100); // frames pause in the background: don't wait on them
    });
  }, [p, pull, origin, id, H, leave, navigation]);

  // The pull gets harder the further it goes and never passes PULL_MAX (about half the screen). Far enough
  // (CLOSE_AT) or quick enough (a flick) closes the card on release; otherwise it springs back.
  const PULL_MAX = H * 0.45;
  const CLOSE_AT = Math.min(140, H * 0.18);
  const buzz = useCallback(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), []);
  const dismiss = usePanGesture({
    // Downward only: an upward drag never starts it, so scrolling up through the card is untouched.
    activeOffsetY: 12,
    failOffsetX: [-24, 24],
    onActivate: () => {
      "worklet";
      fromTop.value = scrollY.value <= 0.5;
      armed.value = false;
    },
    onUpdate: (e) => {
      "worklet";
      if (!fromTop.value) return;
      const d = Math.max(0, e.translationY);
      pull.value = PULL_MAX * (1 - 1 / ((d * 0.55) / PULL_MAX + 1));
      // A tap of haptics when it's far enough to close (and again if it goes back under).
      const past = pull.value >= CLOSE_AT;
      if (past !== armed.value) {
        armed.value = past;
        if (past) runOnJS(buzz)();
      }
    },
    onDeactivate: (e) => {
      "worklet";
      if (!fromTop.value) return;
      fromTop.value = false;
      if (pull.value >= CLOSE_AT || (e.velocityY > 900 && pull.value > 24)) {
        // Every swipe that closes the card buzzes: a long pull already did on crossing the line, a flick does now.
        if (!armed.value) runOnJS(buzz)();
        runOnJS(close)();
      }
      // Settles back with a plain ease-out: no spring, so no bounce past the top.
      else pull.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) });
    },
  });
  const pulled = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value }] }));

  // Only while this screen is the one in front: with the edit screen over it, Back belongs to that screen. (Listening
  // all the time closed this card from under the edit screen, and its leftover close then shut the next card opened.)
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        close();
        return true;
      });
      return () => sub.remove();
    }, [close]),
  );

  // ---- animated pieces ----
  const box = origin?.box ?? { x: 0, y: H, width: W, height: H };
  const corners = origin?.radius ?? { tl: 0, tr: 0, bl: 0, br: 0 };
  // Hide the wallet tile underneath while this copy of it is on screen.
  useEffect(() => {
    if (!hasOrigin) return;
    setOpenCard(id);
    return () => setOpenCard(null);
  }, [id, hasOrigin]);
  const surface = useAnimatedStyle(() => ({
    left: interpolate(p.value, [0, 1], [box.x, 0]),
    top: interpolate(p.value, [0, 1], [box.y, 0]),
    width: interpolate(p.value, [0, 1], [box.width, W]),
    height: interpolate(p.value, [0, 1], [box.height, H]),
    // Corners stay the tile's own until the card has nearly filled the screen, then square off.
    borderTopLeftRadius: interpolate(p.value, [0, 0.75, 1], [corners.tl, corners.tl, 0], "clamp"),
    borderTopRightRadius: interpolate(p.value, [0, 0.75, 1], [corners.tr, corners.tr, 0], "clamp"),
    borderBottomLeftRadius: interpolate(p.value, [0, 0.75, 1], [corners.bl, corners.bl, 0], "clamp"),
    borderBottomRightRadius: interpolate(p.value, [0, 0.75, 1], [corners.br, corners.br, 0], "clamp"),
    opacity: origin ? 1 : interpolate(p.value, [0, 0.4], [0, 1], "clamp"),
  }));
  // `ratio` = start size / end size: the title's font sizes (it may wrap onto two lines); for the logo, null = the
  // measured heights. Heights, not widths: a wide logo is up to 3× as wide as it is high at both ends, so comparing
  // its width with the other end's height started it ~3× too big and it spilled out of the card.
  const morph = (from: Rect | null | undefined, to: Rect | null | undefined, ratio: number | null) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useAnimatedStyle(() => {
      // Nothing to morph from (opened from a widget or a link): fade and rise with the rest of the screen, both ways,
      // so closing doesn't leave the logo and name on screen after the card has gone.
      if (!from || !to)
        return {
          opacity: target ? interpolate(p.value, [0.35, 0.85], [0, 1], "clamp") : 0,
          transform: [{ translateY: interpolate(p.value, [0, 1], [16, 0], "clamp") }],
        };
      const start = ratio ?? (to.height > 0 ? from.height / to.height : 1);
      const s = interpolate(p.value, [0, 1], [start, 1]);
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
  const logoStyle = morph(origin?.logo, target?.logo, null);
  const nameStyle = morph(origin?.name, target?.name, (origin?.nameSize ?? TITLE) / TITLE);
  // The name can wrap differently on the tile and here (another width, size and weight), and a scaled copy of this
  // screen's name didn't line up with the tile's lines. So while it morphs, the tile's own version (its width, lines
  // and weight, drawn at this size and scaled down with the rest) crossfades with this screen's.
  const tileName = origin?.name ? { width: Math.ceil(origin.name.width * (TITLE / origin.nameSize)) + 2, lines: origin.nameLines ?? 1, align: origin.nameAlign ?? "left" } : null;
  const ownNameFade = useAnimatedStyle(() => ({ opacity: tileName ? interpolate(p.value, [0.25, 0.7], [0, 1], "clamp") : 1 }));
  const tileNameFade = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0.25, 0.7], [1, 0], "clamp") }));
  const controls = useFadeUp(p, 0.45, 16);
  const panel = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0.15, 0.55], [0, 1], "clamp"),
    transform: [{ translateY: interpolate(p.value, [0, 1], [H * 0.16, 0]) }],
  }));
  // The header stays where it is as the panel covers it, settling back a touch (smaller, fainter) for depth.
  // Scrolling, the logo and name rise at 60% of the scroll and slip away behind the solid bar while the panel comes
  // up over them. Pulled down, they follow the panel a little (a third as far, a touch bigger), so the pull feels
  // alive without the header coming loose. All of it scaled by `p`: as the card closes the header eases back to
  // where it was measured, so the logo and name glide into their tile rather than from a shifted spot.
  // The bar's solid colour only once the card has all but filled the screen (no block of colour ahead of it).
  const barReveal = useDerivedValue(() => interpolate(p.value, [0.8, 1], [0, 1], "clamp"));
  const head = useAnimatedStyle(() => {
    const k = p.value;
    const scrolled = interpolate(scrollY.value, [0, collapse], [0, 1], "clamp");
    return {
      opacity: 1 - 0.5 * scrolled * k,
      transform: [
        { translateY: (pull.value * 0.3 - Math.max(0, scrollY.value) * 0.6) * k },
        { scale: 1 + (-0.04 * scrolled + interpolate(pull.value, [0, PULL_MAX], [0, 0.04], "clamp")) * k },
      ],
    };
  });

  if (!card) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, backgroundColor: "#0a0a0a" }}>
        <T weight="black" size={24} color="#fff">
          Card not found.
        </T>
        <Pressable onPress={() => router.replace("/")}>
          <T weight="bold" color="#fff">
            Back to your cards
          </T>
        </Pressable>
      </View>
    );
  }

  const fg = cardForeground(card.color, card.textColor);
  const pretty = formatCardNumber(card.number, card.barcodeFormat);
  const copy = async () => {
    await Clipboard.setStringAsync(card.number);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };
  const share = () => void Share.share({ title: card.name, message: `${card.name}\n${pretty}` });
  const codeWidth = Math.min(W - 40, 520);

  return (
    <View style={{ flex: 1, opacity: gone ? 0 : 1 }} pointerEvents={leaving ? "none" : "auto"}>
      <StatusBar style={fg === "#ffffff" ? "light" : "dark"} />
      {/* The coloured box that grows out of the wallet tile. */}
      <Animated.View style={[{ position: "absolute", backgroundColor: card.color, overflow: "hidden" }, surface]} />

      {/* Logo and name: still, under the panel as it scrolls up. */}
      <Animated.View
        pointerEvents="none"
        onLayout={(e) => {
          setHeadH(Math.round(e.nativeEvent.layout.height));
          void onContentLayout();
        }}
        style={[{ position: "absolute", top: headTop, left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 16, transformOrigin: "top" }, head]}
      >
        {/* Measured on a plain wrapper: the inner view is the one that moves (measuring it mid-morph would read its moved spot). */}
        <View ref={logoRef} collapsable={false} onLayout={() => void onContentLayout()}>
          <Animated.View style={logoStyle}>
            <CardLogo card={card} size={LOGO} />
          </Animated.View>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View ref={nameRef} collapsable={false} style={{ alignSelf: "flex-start", maxWidth: "100%" }} onLayout={() => void onContentLayout()}>
            <Animated.View style={nameStyle}>
              <Animated.View style={ownNameFade}>
                <T weight="black" size={TITLE} tight color={fg} numberOfLines={2}>
                  {card.name}
                </T>
              </Animated.View>
              {tileName && (
                <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, left: 0, width: tileName.width }, tileNameFade]}>
                  <T weight="extrabold" size={TITLE} tight color={fg} numberOfLines={tileName.lines} style={{ textAlign: tileName.align }}>
                    {card.name}
                  </T>
                </Animated.View>
              )}
            </Animated.View>
          </View>
        </View>
      </Animated.View>

      {/* Pulled down, only the panel moves with the finger: more of the header's colour shows above it. */}
      <GestureDetector gesture={dismiss}>
        <Animated.View style={[{ flex: 1 }, pulled]}>
          <AnimatedScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1 }}
            showsVerticalScrollIndicator={false}
            bounces={false}
            overScrollMode="never"
            simultaneousWith={dismiss}
            scrollEventThrottle={16}
            onScroll={onScroll}
            // Never left half way: rests at the top (header showing) or with the panel tucked under the bar. The
            // native snap eases in without overshoot.
            snapToOffsets={[0, collapse]}
            snapToEnd={false}
          >
            <View style={{ height: spacer }} />
            <Animated.View style={[{ flex: 1, backgroundColor: "#fff", borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, paddingTop: 28, paddingHorizontal: 20, paddingBottom: insets.bottom + 32, minHeight: H - barH }, panel]}>
              {card.archived && (
                <View style={{ marginTop: -8, marginBottom: 20, flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#f5f5f5", borderRadius: 18, paddingVertical: 10, paddingLeft: 14, paddingRight: 8 }}>
                  <Archive size={16} color="#737373" />
                  <T weight="semibold" size={14} color="#525252" style={{ flex: 1 }}>
                    Archived: hidden from your cards and widgets
                  </T>
                  <Pressable
                    onPress={() => {
                      setArchived(card.id, false);
                      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    }}
                    style={{ backgroundColor: "#0a0a0a", borderRadius: 99, paddingHorizontal: 14, paddingVertical: 8 }}
                  >
                    <T weight="bold" size={13} color="#fff">
                      Restore
                    </T>
                  </Pressable>
                </View>
              )}
              {card.barcodeFormat ? (
                <View style={{ alignItems: "center" }}>
                  <Barcode format={card.barcodeFormat} value={card.number} width={codeWidth} maxHeight={H * 0.42} />
                </View>
              ) : (
                <T weight="semibold" size={14} color="#737373" style={{ textAlign: "center", paddingVertical: 24 }}>
                  No barcode — show this number at the till
                </T>
              )}

              <Pressable onPress={() => void copy()} style={{ marginTop: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 8 }}>
                <T weight="monoBold" size={24} color="#0a0a0a" style={{ letterSpacing: 2, textAlign: "center", flexShrink: 1 }}>
                  {pretty}
                </T>
                <Copy size={16} color="#a3a3a3" />
              </Pressable>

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

              <CardBadges card={card} />
              <MoreInfo card={card} />

              {can("archive") && (
                <Pressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    if (card.archived) {
                      setArchived(card.id, false);
                      return;
                    }
                    // Close first, then put it away: the card shrinks back to its tile before the tile leaves the wallet.
                    close();
                    setTimeout(() => setArchived(card.id, true), CLOSE_MS + 60);
                  }}
                  style={{ marginTop: 28, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 18, backgroundColor: "#f5f5f5" }}
                >
                  {card.archived ? <ArchiveRestore size={18} color="#0a0a0a" /> : <Archive size={18} color="#0a0a0a" />}
                  <T weight="bold" size={15} color="#0a0a0a">
                    {card.archived ? "Restore card" : "Archive card"}
                  </T>
                </Pressable>
              )}
            </Animated.View>
          </AnimatedScrollView>
        </Animated.View>
      </GestureDetector>

      {/* Actions, pinned: the panel tucks in under them, and the card's logo and name join the back button. */}
      <PinnedBar
        y={scrollY}
        // Same as the edit form: the name fades in over the same stretch as the logo grows (BarLogo), so the logo
        // zooms in and slides the name along rather than the two rising in together.
        from={collapse - 67}
        to={collapse}
        rise={false}
        bg={card.color}
        fg={fg}
        style={controls}
        reveal={barReveal}
        title={card.name}
        align="start"
        icon={
          <BarLogo y={scrollY} to={collapse} width={card.logoUri && resolveLogoShape(card.logoShape, knownLogoRatio(card.logoUri)) === "rect" ? 30 * RECT_RATIO : 30} height={30}>
            <CardLogo card={card} size={30} />
          </BarLogo>
        }
        left={<CircleButton icon={ArrowLeft} color={fg} label="Back" onPress={close} />}
        right={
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
            {card.isOwner && sharing && (
              <CircleButton icon={UserPlus} color={fg} label="Sharing" onPress={() => router.push(`/card/${card.id}/sharing`)} />
            )}
            {canEditCard(card) && <CircleButton icon={Pencil} color={fg} label="Edit card" onPress={() => router.push(`/card/${card.id}/edit`)} />}
          </View>
        }
      />
    </View>
  );
}


/**
 * Who else has the card, as badges above More info. Yours: the households it's in (tap: sharing). Someone else's:
 * who shared it, what you can do, and through which household.
 */
function CardBadges({ card }: { card: NonNullable<ReturnType<typeof useCard>> }) {
  const sharing = useSharingAvailable();
  const households = card.households ?? [];
  const badge = (key: string, Icon: typeof Users, text: string, faint?: boolean) => (
    <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#f5f5f5", borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7, maxWidth: "100%" }}>
      <Icon size={15} color="#737373" />
      <T weight="semibold" size={14} color={faint ? "#737373" : "#404040"} numberOfLines={1} style={{ flexShrink: 1 }}>
        {text}
      </T>
    </View>
  );
  const shared = card.isOwner
    ? households.map((h) => badge(h.id, Home, h.name))
    : [
        badge("by", Users, `Shared by ${card.ownerName}`),
        badge("can", card.access === "contributor" ? Pencil : Eye, card.access === "contributor" ? "You can edit" : "View only"),
        ...households.map((h) => badge(h.id, Home, h.name)),
      ];
  const categories = can("categories");
  if (!shared.length && !categories) return null;
  return (
    <View style={{ marginTop: 24, flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {/* The user's own category for the card: tap to change (anyone who sees it, viewers too). */}
      {categories && (
        <Pressable onPress={() => router.push(`/card/${card.id}/category`)} accessibilityRole="button" accessibilityLabel={card.category ? `Category ${card.category}` : "Add a category"}>
          {badge("cat", Tag, card.category ?? "Add category", !card.category)}
        </Pressable>
      )}
      {card.isOwner && sharing ? (
        <Pressable onPress={() => router.push(`/card/${card.id}/sharing`)} accessibilityRole="button" accessibilityLabel="Sharing" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {shared}
        </Pressable>
      ) : (
        shared
      )}
    </View>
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

const same = (a: Rect | null, b: Rect | null) =>
  a === b ||
  (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5);

/** Header bits fade up into place once the card has mostly grown (web: controls fade up). */
function useFadeUp(p: SharedValue<number>, start: number, dy: number) {
  return useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [start, 1], [0, 1], "clamp"),
    transform: [{ translateY: interpolate(p.value, [start, 1], [dy, 0], "clamp") }],
  }));
}
