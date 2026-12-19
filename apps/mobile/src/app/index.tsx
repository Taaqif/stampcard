import { matchesFilter, matchesQuery, type QuickFilter, reorderWithin } from "@stampcard/shared";
import * as Haptics from "expo-haptics";
import { Redirect, router } from "expo-router";
import { Archive, CalendarClock, CalendarX, CloudOff, Keyboard, LayoutGrid, LayoutList, Plus, ScanLine, Search, SquareUser, Users, X } from "lucide-react-native";
import { type ComponentRef, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown, useAnimatedRef } from "react-native-reanimated";
import Sortable from "react-native-sortables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Chip, PressScale } from "@/components/buttons";
import { CardTile } from "@/components/card-tile";
import { StampMark } from "@/components/stamp-mark";
import { SectionTitle, T } from "@/components/text";
import { type LocalCard, useCards } from "@/lib/cards";
import { can, serverCompatibility, setCardOrder, useSettings } from "@/lib/settings";
import { useUpdateState } from "@/lib/updates";
import { sortCards } from "@/lib/sort";
import { scheduleSync, syncNow, useSyncState } from "@/lib/sync";
import { useInvites } from "@/lib/sharing";
import { FONT, RADIUS, useTheme } from "@/lib/theme";
import { refreshWidgets } from "@/widgets/refresh";

const QUICK_FILTERS: { value: QuickFilter; label: string; heading: string; icon: typeof Users }[] = [
  { value: "expiring", label: "Expiring", heading: "Expiring soon", icon: CalendarClock },
  { value: "expired", label: "Expired", heading: "Expired", icon: CalendarX },
  { value: "shared", label: "Shared", heading: "Shared cards", icon: Users },
];

type Section = { key: string; title: string | null; cards: LocalCard[] };

export default function Wallet() {
  const settings = useSettings();
  // The coral dot on the settings button: an app update, or a server that doesn't match this app.
  const updateAvailable = !!useUpdateState().available || !serverCompatibility(settings.server).ok;
  const everything = useCards();
  // Archived cards live on their own screen, out of the wallet (and its search and filters).
  const cards = useMemo(() => everything.filter((c) => !c.archived), [everything]);
  const archived = everything.length - cards.length;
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

  const order = settings.cardOrder.ids;
  const sections = useMemo(() => {
    const list = cards.filter((c) => matchesFilter(c, filter) && matchesQuery(c, q)).sort(sortCards(settings.sort, order));
    if (filter) return [{ key: "f", title: QUICK_FILTERS.find((f) => f.value === filter)!.heading, cards: list }];
    const favs = list.filter((c) => c.favorite);
    const out: Section[] = [
      { key: "fav", title: "Favourites", cards: favs },
      { key: "all", title: favs.length ? "All cards" : null, cards: list.filter((c) => !c.favorite) },
    ];
    return out.filter((s) => s.cards.length);
  }, [cards, q, filter, settings.sort, order]);

  // Hold a card and drag it to reorder (the whole wallet only: not while searching or filtering). Dropping it saves
  // the order as shown, switches the sort to Custom and syncs it (the widgets follow).
  const canReorder = !q.trim() && !filter && can("cardOrder", settings);
  const scroller = useAnimatedRef<Animated.ScrollView>();
  // While dragging: the section's order as it shows now and the lifted card, so list rows round their corners by
  // where they are (the one sliding into the top or bottom takes the outer corners; the lifted one is all round).
  const [live, setLive] = useState<{ section: string; keys: string[]; active: string } | null>(null);
  const dropped = (key: string, moved: LocalCard[]) => {
    const shown = sections.flatMap((s) => s.cards.map((c) => c.id));
    const next = reorderWithin(shown, moved.map((c) => c.id));
    const before = sections.find((s) => s.key === key)?.cards.map((c) => c.id).join();
    if (before === moved.map((c) => c.id).join()) return; // put back where it was
    setCardOrder(next);
    refreshWidgets();
    scheduleSync(500);
  };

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
          {updateAvailable && <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, width: 10, height: 10, borderRadius: 5, backgroundColor: "#F27655", borderWidth: 2, borderColor: t.bg }} />}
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

      <InvitationsBanner />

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

  const list = settings.layout === "list";
  return (
    <Animated.ScrollView
      ref={scroller}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 32 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={settings.server ? <RefreshControl refreshing={sync.running} onRefresh={() => void syncNow()} tintColor={t.muted} colors={[t.text]} progressBackgroundColor={t.surface} /> : undefined}
      style={{ backgroundColor: t.bg }}
    >
      {header}
      {sections.length === 0 &&
        (cards.length === 0 ? (
          <EmptyState />
        ) : (
          <View style={{ paddingVertical: 48, alignItems: "center", gap: 16 }}>
            <T weight="medium" color={t.muted} style={{ textAlign: "center" }}>
              No cards match{q.trim() ? ` “${q.trim()}”` : ""}
              {filter ? ` in ${QUICK_FILTERS.find((f) => f.value === filter)!.label.toLowerCase()} cards` : ""}.
            </T>
            <Button title="Clear search" variant="outline" onPress={() => (setQ(""), setFilter(null))} />
          </View>
        ))}
      {sections.map((sec) => (
        <Animated.View key={sec.key} entering={FadeInDown.duration(260)} style={{ marginBottom: 20 }}>
          {sec.title && <SectionTitle>{sec.title}</SectionTitle>}
          <Sortable.Grid
            data={sec.cards}
            keyExtractor={(c) => c.id}
            columns={cols}
            rowGap={list ? 0 : gap}
            columnGap={gap}
            scrollableRef={scroller}
            sortEnabled={canReorder}
            dragActivationDelay={300}
            activeItemScale={1.04}
            // Lift where it was held, not centred under the finger.
            enableActiveItemSnap={false}
            inactiveItemOpacity={1}
            onDragStart={({ key }) => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              if (list) setLive({ section: sec.key, keys: sec.cards.map((c) => c.id), active: key });
            }}
            onOrderChange={({ indexToKey }) => {
              if (list) setLive((l) => (l && l.section === sec.key ? { ...l, keys: indexToKey } : l));
            }}
            onDragEnd={({ data }) => {
              setLive(null);
              dropped(sec.key, data);
            }}
            renderItem={({ item, index }) => {
              const here = live?.section === sec.key;
              const at = here ? live.keys.indexOf(item.id) : index;
              const lifted = here && live.active === item.id;
              return (
                <CardTile
                  card={item}
                  layout={settings.layout}
                  first={lifted || at === 0}
                  last={lifted || at === sec.cards.length - 1}
                  compact={compact}
                  sortable
                />
              );
            }}
          />
        </Animated.View>
      ))}
      {archived > 0 && !q.trim() && !filter && (
        <Pressable onPress={() => router.push("/archived")} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14 }}>
          <Archive size={16} color={t.muted} />
          <T weight="bold" size={14} color={t.muted}>
            Archived ({archived})
          </T>
        </Pressable>
      )}
    </Animated.ScrollView>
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

/** Someone invited you to a household or a card: one tap to Households, where you join. */
function InvitationsBanner() {
  const t = useTheme();
  const invites = useInvites().data?.invites ?? [];
  if (!invites.length) return null;
  const first = invites[0]!;
  return (
    <Animated.View entering={FadeIn}>
      <PressScale
        onPress={() => router.push("/households")}
        accessibilityRole="button"
        scaleTo={0.98}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: t.primary, borderRadius: 16, paddingVertical: 12, paddingLeft: 14, paddingRight: 10, marginBottom: 12 }}
      >
        <Users size={18} color={t.primaryText} />
        <T weight="semibold" size={14} color={t.primaryText} style={{ flex: 1 }} numberOfLines={2}>
          {invites.length === 1
            ? `${first.invitedBy} invited you to ${first.kind === "household" ? "the household" : "the card"} ${first.name}`
            : `You have ${invites.length} invitations`}
        </T>
        <View style={{ backgroundColor: t.primaryText, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 }}>
          <T weight="bold" size={13} color={t.primary}>
            View
          </T>
        </View>
      </PressScale>
    </Animated.View>
  );
}
