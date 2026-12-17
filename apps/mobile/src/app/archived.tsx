import { router } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleButton } from "@/components/buttons";
import { CardTile } from "@/components/card-tile";
import { PinnedBar, useBarHeight } from "@/components/pinned-bar";
import { T } from "@/components/text";
import { useCards } from "@/lib/cards";
import { useTheme } from "@/lib/theme";

/** Cards put away: out of the wallet and widgets, kept here. Open one to restore or delete it. */
export default function Archived() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const barH = useBarHeight();
  const all = useCards();
  const cards = useMemo(
    () => all.filter((c) => c.archived).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
    [all],
  );
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Animated.ScrollView
        style={{ flex: 1 }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingTop: barH + 6, paddingHorizontal: 16, paddingBottom: insets.bottom + 40 }}
      >
        <T weight="black" size={40} tight>
          Archived
        </T>
        <T color={t.muted} style={{ marginTop: 6, marginBottom: 24 }}>
          Kept, but hidden from your cards and widgets. Open a card to restore or delete it.
        </T>
        {cards.length === 0 ? (
          <T weight="medium" color={t.muted} style={{ textAlign: "center", paddingVertical: 48 }}>
            No archived cards.
          </T>
        ) : (
          <View>
            {cards.map((c, i) => (
              <CardTile key={c.id} card={c} layout="list" first={i === 0} last={i === cards.length - 1} />
            ))}
          </View>
        )}
      </Animated.ScrollView>
      <PinnedBar
        y={scrollY}
        from={4}
        to={44}
        bg={t.bg}
        fg={t.text}
        line={t.border}
        title="Archived"
        left={<CircleButton icon={ArrowLeft} color={t.text} label="Back" onPress={() => router.back()} />}
      />
    </View>
  );
}
