import { matchesFilter, matchesQuery, type QuickFilter } from "@stampcard/shared";
import { Redirect, router } from "expo-router";
import { CalendarClock, CalendarX, CloudOff, Keyboard, LayoutGrid, LayoutList, Plus, ScanLine, Search, SquareUser, Users, X } from "lucide-react-native";
import { type ComponentRef, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Chip, PressScale } from "@/components/buttons";
import { CardTile } from "@/components/card-tile";
import { StampMark } from "@/components/stamp-mark";
import { SectionTitle, T } from "@/components/text";
import { type LocalCard, useCards } from "@/lib/cards";
import { useSettings } from "@/lib/settings";
import { useUpdateState } from "@/lib/updates";
import { sortCards } from "@/lib/sort";
import { syncNow, useSyncState } from "@/lib/sync";
import { FONT, RADIUS, useTheme } from "@/lib/theme";

const QUICK_FILTERS: { value: QuickFilter; label: string; heading: string; icon: typeof Users }[] = [
  { value: "expiring", label: "Expiring", heading: "Expiring soon", icon: CalendarClock },
  { value: "expired", label: "Expired", heading: "Expired", icon: CalendarX },
  { value: "shared", label: "Shared", heading: "Shared with household", icon: Users },
];


type Item =
  | { type: "title"; key: string; title: string }
  | { type: "row"; key: string; cards: LocalCard[]; first: boolean; last: boolean }
  | { type: "gap"; key: string };

export default function Wallet() {
  const settings = useSettings();
  const updateAvailable = !!useUpdateState().available;
  const cards = useCards();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const sync = useSyncState();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<QuickFilter | null>(null);
  const search = useRef<ComponentRef<typeof TextInput>>(null);
  // Two columns on phones, one on very narrow screens, three on tablets. Phone tiles are compact.
  const cols = settings.layout === "list" ? 1 : width >= 1000 ? 3 : width >= 340 ? 2 : 1;
  const compact = cols >= 2 && width < 700;
  const gap = compact ? 10 : 12;

  const { items, count } = useMemo(() => {
    const list = cards.filter((c) => matchesFilter(c, filter) && matchesQuery(c, q)).sort(sortCards(settings.sort));
    const out: Item[] = [];
    const section = (key: string, title: string | null, group: LocalCard[]) => {
      if (!group.length) return;
      if (title) out.push({ type: "title", key: `t-${key}`, title });
      for (let i = 0; i < group.length; i += cols)
        out.push({ type: "row", key: `${key}-${group[i]!.id}`, cards: group.slice(i, i + cols), first: i === 0, last: i + cols >= group.length });
      out.push({ type: "gap", key: `g-${key}` });
    };
    if (filter) section("f", QUICK_FILTERS.find((f) => f.value === filter)!.heading, list);
    else {
      const favs = list.filter((c) => c.favorite);
      section("fav", "Favourites", favs);
      section("all", favs.length ? "All cards" : null, list.filter((c) => !c.favorite));
    }
    return { items: out, count: list.length };
  }, [cards, q, filter, settings.sort, cols]);

  const counts = useMemo(
    () => Object.fromEntries(QUICK_FILTERS.map((f) => [f.value, cards.filter((c) => matchesFilter(c, f.value)).length])) as Record<QuickFilter, number>,
    [cards],
  );

  if (!settings.onboarded) return <Redirect href="/welcome" />;

  const LayoutIcon = settings.layout === "list" ? LayoutList : settings.layout === "card" ? SquareUser : LayoutGrid;
  const name = settings.server?.user.name || settings.name;
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "";

  const header = (
    <View style={{ paddingTop: insets.top + 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 20 }}>
        <PressScale onPress={() => router.push("/settings")} accessibilityLabel="Settings" scaleTo={0.92} hitSlop={8}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.primary, alignItems: "center", justifyContent: "center" }}>
            {initials ? (
              <T weight="extrabold" size={16} color={t.primaryText}>
                {initials}
              </T>
            ) : (
              <SquareUser size={20} color={t.primaryText} />
            )}
          </View>
          {updateAvailable && <View pointerEvents="none" style={{ position: "absolute", top: -1, right: -1, width: 12, height: 12, borderRadius: 6, backgroundColor: "#F27655", borderWidth: 2, borderColor: t.bg }} />}
          <View style={{ position: "absolute", right: -9, bottom: -10 }}>
            <StampMark size={30} color="#0F1115" paper="#fff" outline="#fff" outlineWidth={1.6} />
          </View>
        </PressScale>
        <T weight="black" size={34} tight numberOfLines={1} style={{ flex: 1, marginLeft: 4 }}>
          {settings.server?.instanceName || "Stamp Card"}
        </T>
        <PressScale
          onPress={() => router.push("/view")}
          accessibilityLabel="View options"
          scaleTo={0.9}
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}
        >
          <LayoutIcon size={20} color={t.text} />
        </PressScale>
        <PressScale
          onPress={() => router.push("/new")}
          accessibilityLabel="Add card"
          scaleTo={0.9}
          style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: t.primary }}
        >
          <Plus size={22} color={t.primaryText} strokeWidth={3} />
        </PressScale>
      </View>

      {(sync.lastError || (sync.offline && settings.server)) && (
        <Animated.View entering={FadeIn} style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: t.subtle, borderRadius: 14, padding: 12, marginBottom: 12 }}>
          <CloudOff size={16} color={t.muted} />
          <T size={13} weight="medium" color={t.muted} style={{ flex: 1 }}>
            {sync.lastError ?? "Offline. Your cards work as normal; changes sync when you're back."}
          </T>
          {settings.server?.needsReconnect && (
            <Pressable onPress={() => router.push("/connect")}>
              <T weight="bold" size={13}>
                Reconnect
              </T>
            </Pressable>
          )}
        </Animated.View>
      )}

      {cards.length > 0 && (
        <View style={{ gap: 12, marginBottom: 24 }}>
          <View style={{ justifyContent: "center" }}>
            <TextInput
              ref={search}
              value={q}
              onChangeText={setQ}
              placeholder="Search name, number, notes, details…"
              placeholderTextColor={t.muted}
              returnKeyType="search"
              autoCorrect={false}
              style={{
                height: 50,
                borderRadius: RADIUS.field,
                backgroundColor: t.surface,
                borderWidth: 1,
                borderColor: t.border,
                paddingLeft: 48,
                paddingRight: 48,
                fontFamily: FONT.regular,
                fontSize: 16,
                color: t.text,
              }}
            />
            {/* After the input: drawn on top of its background (it was hidden underneath). */}
            <View pointerEvents="none" style={{ position: "absolute", left: 16 }}>
              <Search size={20} color={t.muted} />
            </View>
            {q !== "" && (
              <Pressable onPress={() => setQ("")} accessibilityLabel="Clear search" hitSlop={8} style={{ position: "absolute", right: 8, width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" }}>
                <X size={20} color={t.muted} />
              </Pressable>
            )}
          </View>
          {QUICK_FILTERS.some((f) => counts[f.value] > 0) && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1, marginLeft: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                {QUICK_FILTERS.filter((f) => counts[f.value] > 0 || filter === f.value).map((f) => (
                  <Chip key={f.value} label={f.label} icon={f.icon} count={counts[f.value]} active={filter === f.value} onPress={() => setFilter(filter === f.value ? null : f.value)} />
                ))}
              </ScrollView>
              {filter && (
                <Pressable onPress={() => setFilter(null)} style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 40, paddingHorizontal: 10 }}>
                  <X size={16} color={t.muted} />
                  <T weight="bold" size={14} color={t.muted}>
                    Clear
                  </T>
                </Pressable>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );

  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.key}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={settings.server ? <RefreshControl refreshing={sync.running} onRefresh={() => void syncNow()} tintColor={t.muted} colors={[t.text]} progressBackgroundColor={t.surface} /> : undefined}
      ListEmptyComponent={
        cards.length === 0 ? (
          <EmptyState />
        ) : (
          <View style={{ paddingVertical: 48, alignItems: "center", gap: 16 }}>
            <T weight="medium" color={t.muted} style={{ textAlign: "center" }}>
              No cards match{q.trim() ? ` “${q.trim()}”` : ""}
              {filter ? ` in ${QUICK_FILTERS.find((f) => f.value === filter)!.label.toLowerCase()} cards` : ""}.
            </T>
            <Button title="Clear search" variant="outline" onPress={() => (setQ(""), setFilter(null))} />
          </View>
        )
      }
      renderItem={({ item, index }) => {
        if (item.type === "title") return <SectionTitle>{item.title}</SectionTitle>;
        if (item.type === "gap") return <View style={{ height: 20 }} />;
        const list = settings.layout === "list";
        return (
          <Animated.View
            entering={count < 40 ? FadeInDown.delay(Math.min(index, 10) * 25).duration(260) : undefined}
            layout={LinearTransition.duration(220)}
            style={{ flexDirection: "row", gap, marginBottom: list ? 0 : gap }}
          >
            {item.cards.map((c) => (
              <View key={c.id} style={{ flex: 1 }}>
                <CardTile card={c} layout={settings.layout} first={item.first} last={item.last} compact={compact} />
              </View>
            ))}
            {item.cards.length < cols && <View style={{ flex: cols - item.cards.length }} />}
          </Animated.View>
        );
      }}
      style={{ backgroundColor: t.bg }}
    />
  );
}

function EmptyState() {
  const t = useTheme();
  return (
    <Animated.View entering={FadeInDown.duration(300)} style={{ borderRadius: 28, borderWidth: 2, borderStyle: "dashed", borderColor: t.border, padding: 28, alignItems: "center", gap: 8, marginTop: 8 }}>
      <T weight="black" size={26} tight>
        No cards yet.
      </T>
      <T color={t.muted} style={{ textAlign: "center", marginBottom: 12 }}>
        Scan a loyalty card's barcode or type its number. Everything stays on this phone and works offline.
      </T>
      <Button title="Scan a card" icon={ScanLine} onPress={() => router.push("/new?scan=1")} style={{ alignSelf: "stretch" }} />
      <Button title="Type the number" icon={Keyboard} variant="outline" onPress={() => router.push("/new")} style={{ alignSelf: "stretch" }} />
    </Animated.View>
  );
}
