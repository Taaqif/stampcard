import * as Haptics from "expo-haptics";
import type { LucideIcon } from "lucide-react-native";
import { ActivityIndicator, Pressable, View, type PressableProps, type ViewStyle } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { RADIUS, useTheme } from "@/lib/theme";
import { T } from "./text";

const APressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that dips slightly when touched (web: active:scale-[0.98]). */
export function PressScale({
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  scale,
  ...props
}: PressableProps & { style?: ViewStyle | ViewStyle[]; scaleTo?: number; scale?: SharedValue<number> }) {
  const own = useSharedValue(1);
  const s = scale ?? own;
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <APressable
      {...props}
      onPressIn={(e) => {
        s.value = withSpring(scaleTo, { duration: 180, dampingRatio: 1 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        s.value = withSpring(1, { duration: 260, dampingRatio: 0.7 });
        onPressOut?.(e);
      }}
      style={[style, a]}
    />
  );
}

/** Round icon button tinted from the colour it sits on (web: bg-current/15). */
export function CircleButton({
  icon: Icon,
  color,
  onPress,
  label,
  filled,
  size = 44,
}: {
  icon: LucideIcon;
  color: string;
  onPress: () => void;
  label: string;
  filled?: boolean;
  size?: number;
}) {
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      scaleTo={0.9}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: hexA(color, 0.15) }}
    >
      <Icon size={20} color={color} strokeWidth={2.5} fill={filled ? color : "none"} />
    </PressScale>
  );
}

export function Button({
  title,
  icon: Icon,
  onPress,
  variant = "primary",
  loading,
  disabled,
  style,
  color,
}: {
  title: string;
  icon?: LucideIcon;
  onPress: () => void;
  variant?: "primary" | "outline" | "ghost" | "danger";
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  /** Text and icon colour, for buttons on a surface that ignores the theme (the camera). */
  color?: string;
}) {
  const t = useTheme();
  const bg = variant === "primary" ? t.primary : variant === "danger" ? t.danger : "transparent";
  const fg = color ?? (variant === "primary" ? t.primaryText : variant === "danger" ? "#fff" : t.text);
  return (
    <PressScale
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={[
        {
          height: 52,
          borderRadius: RADIUS.field,
          paddingHorizontal: 20,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: bg,
          borderWidth: variant === "outline" ? 1.5 : 0,
          borderColor: t.border,
          opacity: disabled ? 0.5 : 1,
        },
        style ?? {},
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : Icon ? <Icon size={20} color={fg} strokeWidth={2.5} /> : null}
      <T weight="bold" size={16} color={fg}>
        {title}
      </T>
    </PressScale>
  );
}

/** Pill chip (filters, presets). */
export function Chip({ label, active, onPress, icon: Icon, count }: { label: string; active?: boolean; onPress: () => void; icon?: LucideIcon; count?: number }) {
  const t = useTheme();
  const fg = active ? t.primaryText : t.text;
  return (
    <PressScale
      onPress={onPress}
      scaleTo={0.94}
      style={{
        height: 40,
        borderRadius: RADIUS.pill,
        paddingHorizontal: 14,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: active ? t.primary : t.surface,
        borderWidth: active ? 0 : 1,
        borderColor: t.border,
      }}
    >
      {Icon && <Icon size={16} color={fg} strokeWidth={2.5} />}
      <T weight="bold" size={14} color={fg}>
        {label}
      </T>
      {count !== undefined && (
        <T weight="bold" size={14} color={fg} style={{ opacity: 0.6 }}>
          {count}
        </T>
      )}
    </PressScale>
  );
}

export function Spinner() {
  const t = useTheme();
  return (
    <View style={{ padding: 24, alignItems: "center" }}>
      <ActivityIndicator color={t.muted} />
    </View>
  );
}

/** #rrggbb + alpha → rgba(). */
export function hexA(hex: string, a: number) {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(n)) return `rgba(255,255,255,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
