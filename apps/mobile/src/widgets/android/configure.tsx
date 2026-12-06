import { readableOn } from "@stampcard/shared";
import { FlatList, Pressable, useColorScheme, View } from "react-native";
import type { WidgetConfigurationScreenProps } from "react-native-android-widget";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { CardLogo } from "@/components/card-logo";
import { T } from "@/components/text";
import { getCards } from "@/lib/cards";
import { getSettings } from "@/lib/settings";
import { sortCards } from "@/lib/sort";
import { setWidgetCard } from "../data";
import { renderAndroidWidget } from "./task-handler";

/** Shown by Android when a "Card" widget is added (or reconfigured): pick which card it shows. */
export function WidgetConfigScreen(props: WidgetConfigurationScreenProps) {
  return (
    <SafeAreaProvider>
      <Picker {...props} />
    </SafeAreaProvider>
  );
}

function Picker({ widgetInfo, renderWidget, setResult }: WidgetConfigurationScreenProps) {
  const dark = useColorScheme() === "dark";
  const insets = useSafeAreaInsets();
  const cards = [...getCards()].sort(sortCards(getSettings().sort));
  const bg = dark ? "#0a0a0a" : "#fafafa";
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
              borderRadius: 18,
              backgroundColor: item.color,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            <CardLogo card={item} size={40} />
            <T weight="extrabold" size={18} tight color={readableOn(item.color)} numberOfLines={1} style={{ flex: 1 }}>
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
