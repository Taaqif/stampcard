import { HOUSEHOLD_ROLE_LABELS, type HouseholdRole } from "@stampcard/shared";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ArrowLeft, Copy, type LucideIcon, Share as ShareIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, Share, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleButton, hexA, PressScale } from "@/components/buttons";
import { PinnedBar, useBarHeight } from "@/components/pinned-bar";
import { T } from "@/components/text";
import { RADIUS, useTheme } from "@/lib/theme";

const CORAL = "#F27655";

/** A plain screen with a big title that tucks into the bar as it scrolls (like Settings). */
export function SharingScreen({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const barH = useBarHeight();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.ScrollView
        style={{ flex: 1 }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingTop: barH + 6, paddingHorizontal: 16, paddingBottom: insets.bottom + 40, gap: 28 }}
      >
        <T weight="black" size={40} tight numberOfLines={2}>
          {title}
        </T>
        {children}
      </Animated.ScrollView>
      <PinnedBar
        y={scrollY}
        from={4}
        to={44}
        bg={t.bg}
        fg={t.text}
        line={t.border}
        title={title}
        left={<CircleButton icon={ArrowLeft} color={t.text} label="Back" onPress={() => router.back()} />}
      />
    </View>
  );
}

export function Panel({ children, highlight, gap = 14 }: { children: ReactNode; highlight?: boolean; gap?: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        backgroundColor: t.surface,
        borderRadius: RADIUS.sheet - 8,
        borderWidth: highlight ? 1.5 : 1,
        borderColor: highlight ? hexA(CORAL, 0.6) : t.border,
        padding: 16,
        gap,
      }}
    >
      {children}
    </View>
  );
}

/** Icon in a soft circle, a title and a line under it; anything else on the right. */
export function ItemRow({ icon: Icon, title, detail, right, color }: { icon?: LucideIcon; title: string; detail?: string; right?: ReactNode; color?: string }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      {Icon && (
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color ?? t.subtle, alignItems: "center", justifyContent: "center" }}>
          <Icon size={19} color={color ? "#fff" : t.text} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="bold" size={16} numberOfLines={1}>
          {title}
        </T>
        {detail ? (
          <T size={13} color={t.muted} numberOfLines={2}>
            {detail}
          </T>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** Small pill button (Accept, Remove, Copy…). */
export function SmallButton({ title, icon: Icon, onPress, variant = "outline", disabled }: { title?: string; icon?: LucideIcon; onPress: () => void; variant?: "primary" | "outline" | "danger"; disabled?: boolean }) {
  const t = useTheme();
  const bg = variant === "primary" ? t.primary : "transparent";
  const fg = variant === "primary" ? t.primaryText : variant === "danger" ? t.danger : t.text;
  return (
    <PressScale
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      disabled={disabled}
      scaleTo={0.94}
      accessibilityRole="button"
      accessibilityLabel={title}
      hitSlop={4}
      style={{
        height: 36,
        minWidth: 36,
        paddingHorizontal: title ? 14 : 0,
        borderRadius: RADIUS.pill,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        backgroundColor: bg,
        borderWidth: variant === "primary" ? 0 : 1,
        borderColor: t.border,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {Icon && <Icon size={16} color={fg} strokeWidth={2.5} />}
      {title ? (
        <T weight="bold" size={14} color={fg}>
          {title}
        </T>
      ) : null}
    </PressScale>
  );
}

export const ROLE_HINTS: Record<HouseholdRole, string> = {
  manager: "Invites people and manages the household",
  contributor: "Can edit shared cards",
  viewer: "Can use shared cards, not change them",
};

/** Role chips: household roles, or (`card`) the two a single card can be shared with. */
export function RolePicker<R extends HouseholdRole>({ value, onChange, card }: { value: R; onChange: (r: R) => void; card?: boolean }) {
  const t = useTheme();
  const roles = (card ? ["viewer", "contributor"] : ["viewer", "contributor", "manager"]) as R[];
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
        {roles.map((r) => {
          const on = r === value;
          return (
            <Pressable
              key={r}
              onPress={() => {
                void Haptics.selectionAsync();
                onChange(r);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{
                height: 36,
                paddingHorizontal: 14,
                borderRadius: RADIUS.pill,
                justifyContent: "center",
                backgroundColor: on ? t.primary : "transparent",
                borderWidth: on ? 0 : 1,
                borderColor: t.border,
              }}
            >
              <T weight="bold" size={14} color={on ? t.primaryText : t.text}>
                {HOUSEHOLD_ROLE_LABELS[r]}
              </T>
            </Pressable>
          );
        })}
      </View>
      <T size={13} color={t.muted}>
        {ROLE_HINTS[value]}
      </T>
    </View>
  );
}

/** A link to hand on: the address, Copy and Share. */
export function LinkBox({ url, note }: { url: string; note?: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: t.subtle, borderRadius: 14, padding: 6, paddingLeft: 12 }}>
        <T weight="monoBold" size={12} color={t.muted} numberOfLines={1} style={{ flex: 1 }} selectable>
          {url.replace(/^https?:\/\//, "")}
        </T>
        <SmallButton
          icon={Copy}
          title="Copy"
          onPress={() => {
            void Clipboard.setStringAsync(url);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }}
        />
        <SmallButton icon={ShareIcon} onPress={() => void Share.share({ message: url })} />
      </View>
      {note ? (
        <T size={13} color={t.muted}>
          {note}
        </T>
      ) : null}
    </View>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <T size={14} color={t.muted}>
      {children}
    </T>
  );
}
