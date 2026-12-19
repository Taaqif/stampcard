import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "./text";

/** The round buttons' size, and the space under them before the content. */
export const BAR_BUTTON = 44;
const BELOW = 10;

/** Height of the pinned bar: the status bar, 12 of air, the buttons and a little under them. */
export function useBarHeight() {
  return useSafeAreaInsets().top + 12 + BAR_BUTTON + BELOW;
}

/**
 * The bar of actions pinned to the top of a scrolling screen (the same on the card, its edit form and settings).
 * Solid, so content scrolls away behind it; between `from` and `to` scrolled, a compact title takes the place of
 * the big one that scrolled away (and on plain screens a hairline appears under it).
 */
export function PinnedBar({
  y,
  from,
  to,
  bg,
  fg,
  left,
  right,
  title,
  titleAlways,
  align = "center",
  reveal,
  icon,
  line,
  style,
  rise = true,
}: {
  /** How far the screen has scrolled. */
  y: SharedValue<number>;
  from: number;
  to: number;
  bg: string;
  fg: string;
  left: ReactNode;
  right?: ReactNode;
  /** Compact title, shown once the screen's own title has scrolled under the bar (or always). */
  title?: string;
  titleAlways?: boolean;
  /** "start": next to the left button (a screen with more buttons on one side); default centred. */
  align?: "center" | "start";
  icon?: ReactNode;
  /** A hairline under the bar once content is passing under it (plain screens; coloured ones need none). */
  line?: string;
  style?: ComponentProps<typeof Animated.View>["style"];
  /** The compact title rises into place as it appears (off: it only fades, e.g. when a BarLogo slides it along). */
  rise?: boolean;
  /** How much of the solid background shows (default: all of it, always). */
  reveal?: SharedValue<number>;
}) {
  const insets = useSafeAreaInsets();
  const height = useBarHeight();
  // Solid: whatever scrolls up goes behind the bar. `reveal` (0–1) can hold it back, e.g. while a screen grows in.
  const backdrop = useAnimatedStyle(() => ({ opacity: reveal ? reveal.value : 1 }));
  const compact = useAnimatedStyle(() =>
    titleAlways
      ? { opacity: 1 }
      : {
          opacity: interpolate(
            y.value,
            [from + (to - from) * 0.4, to],
            [0, 1],
            "clamp",
          ),
          transform: [
            {
              translateY: rise
                ? interpolate(
                    y.value,
                    [from + (to - from) * 0.4, to],
                    [8, 0],
                    "clamp",
                  )
                : 0,
            },
          ],
        },
  );
  const hairline = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [to, to + 24], [0, 1], "clamp"),
  }));
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        { position: "absolute", top: 0, left: 0, right: 0, height, zIndex: 10 },
        style,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: bg,
          },
          backdrop,
        ]}
      />
      {line && (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 1,
              backgroundColor: line,
            },
            hairline,
          ]}
        />
      )}
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top: insets.top + 12,
          left: 16,
          right: 16,
          height: BAR_BUTTON,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        {left}
        <Animated.View
          pointerEvents="none"
          style={[
            {
              flex: 1,
              minWidth: 0,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: align === "start" ? "flex-start" : "center",
              gap: 8,
            },
            compact,
          ]}
        >
          {icon}
          {title !== undefined && (
            <T
              weight="extrabold"
              size={16}
              color={fg}
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {title}
            </T>
          )}
        </Animated.View>
        {right ?? <View style={{ width: BAR_BUTTON }} />}
      </View>
    </Animated.View>
  );
}

/**
 * A logo that grows into the bar's title as the screen scrolls past `to` (the card screen and the edit form):
 * it opens up from nothing to its width, scaling in, so the title slides along to make room.
 */
export function BarLogo({ y, to, width, height, children }: { y: SharedValue<number>; to: number; width: number; height: number; children: ReactNode }) {
  const grow = useAnimatedStyle(() => {
    const k = interpolate(y.value, [to - 40, to], [0, 1], "clamp");
    return { opacity: k, width: k * (width + 8), transform: [{ scale: 0.6 + k * 0.4 }] };
  });
  return <Animated.View style={[{ height, alignItems: "center", justifyContent: "center", overflow: "visible" }, grow]}>{children}</Animated.View>;
}
