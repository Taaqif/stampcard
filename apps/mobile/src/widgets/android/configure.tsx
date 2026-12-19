import { cardForeground } from "@stampcard/shared";
import { useState } from "react";
import { FlatList, Pressable, ScrollView, Switch, useColorScheme, View } from "react-native";
import type { WidgetConfigurationScreenProps } from "react-native-android-widget";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { CardLogo } from "@/components/card-logo";
import { T } from "@/components/text";
import { getCards } from "@/lib/cards";
import { Button } from "@/components/buttons";
import { getSettings, WIDGET_DEFAULTS, type WidgetPrefs, widgetPrefs } from "@/lib/settings";
import { sortCards } from "@/lib/sort";
import { useTheme } from "@/lib/theme";
import { setWidgetCard, setWidgetPrefs, widgetOwnPrefs } from "../data";
import { WidgetPrefsForm } from "../prefs-form";
import { WidgetPrefsPreview } from "./preview";
import { renderAndroidWidget } from "./task-handler";

/**
 * Shown by Android when a widget is reconfigured (long-press → Settings / pencil), and when a "Card" widget is
 * added: the Card widget picks its card, the Wallet widget its own look.
 */
export function WidgetConfigScreen(props: WidgetConfigurationScreenProps) {
  return <SafeAreaProvider>{props.widgetInfo.widgetName === "Favourites" ? <WalletSettings {...props} /> : <Picker {...props} />}</SafeAreaProvider>;
}

/** One Wallet widget's look: the app's widget settings, or its own. */
function WalletSettings({ widgetInfo, renderWidget, setResult }: WidgetConfigurationScreenProps) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const own = widgetOwnPrefs(widgetInfo.widgetId);
  const [follow, setFollow] = useState(!own);
  const [draft, setDraft] = useState<WidgetPrefs>(own ? { ...WIDGET_DEFAULTS, ...own } : widgetPrefs());
  const shown = follow ? widgetPrefs() : draft;
  const save = () => {
    setWidgetPrefs(widgetInfo.widgetId, follow ? null : draft);
    renderWidget(renderAndroidWidget(widgetInfo));
    setResult("ok");
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: insets.top + 24, paddingBottom: 24, gap: 20 }}>
        <View>
          <T weight="black" size={30} tight>
            Cards widget
          </T>
          <T size={15} color={t.muted} style={{ marginTop: 4 }}>
            How this widget looks. Your other Cards widgets keep their own.
          </T>
        </View>
        {/* Same proportions as the widget on the home screen. */}
        <WidgetPrefsPreview prefs={shown} size={{ width: widgetInfo.width, height: widgetInfo.height }} />
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T weight="bold" size={16}>
              Same as the app's settings
            </T>
            <T size={13} color={t.muted}>
              Follows Settings → Cards widget, now and when you change it there.
            </T>
          </View>
          <Switch value={follow} onValueChange={setFollow} />
        </View>
        {!follow && (
          <WidgetPrefsForm
            value={draft}
            onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
            numberHint="Not shown under QR and other square codes."
          />
        )}
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 10, padding: 16, paddingBottom: insets.bottom + 16, borderTopWidth: 1, borderColor: t.border }}>
        <Button title="Cancel" variant="ghost" style={{ flex: 1 }} onPress={() => setResult("cancel")} />
        <Button title="Save" style={{ flex: 1 }} onPress={save} />
      </View>
    </View>
  );
}

function Picker({ widgetInfo, renderWidget, setResult }: WidgetConfigurationScreenProps) {
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const cards = getCards().filter((c) => !c.archived).sort(sortCards(getSettings().sort));
  const bg = dark ? "#181818" : "#fafafa";
  const fg = dark ? "#fafafa" : "#0a0a0a";
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <FlatList
        data={cards}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: 16, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24, gap: 10 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 12 }}>
            <T weight="black" size={30} tight color={fg}>
              Pick a card
            </T>
            <T size={15} color={dark ? "#a1a1a1" : "#737373"} style={{ marginTop: 4 }}>
              The widget shows its barcode, ready to scan. Tap it to open the card.
            </T>
          </View>
        }
        ListEmptyComponent={
          <T size={15} color={fg}>
            No cards yet. Add one in the app first.
          </T>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              setWidgetCard(widgetInfo.widgetId, item.id);
              renderWidget(renderAndroidWidget(widgetInfo));
              setResult("ok");
            }}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
              padding: 14,
              paddingRight: 24,
              // A pill, like the rows in the Wallet widget.
              borderRadius: 999,
              backgroundColor: item.color,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            <CardLogo card={item} size={40} />
            <T weight="extrabold" size={18} tight color={cardForeground(item.color, item.textColor)} numberOfLines={1} style={{ flex: 1 }}>
              {item.name}
            </T>
          </Pressable>
        )}
      />
      <Pressable onPress={() => setResult("cancel")} style={{ padding: 18, paddingBottom: insets.bottom + 18, alignItems: "center" }}>
        <T weight="bold" size={16} color={fg}>
          Cancel
        </T>
      </Pressable>
    </View>
  );
}
