import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/buttons";
import { CategoryPicker } from "@/components/category-picker";
import { T } from "@/components/text";
import { updateCard, useCard } from "@/lib/cards";
import { useTheme } from "@/lib/theme";

/** A card's category, as a sheet over the card (anyone who sees the card: it's their own, like a favourite). */
export default function CardCategory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const card = useCard(id);
  const t = useTheme();
  const insets = useSafeAreaInsets();
  if (!card) return null;
  const set = (category: string | null) => {
    updateCard(card.id, { category });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };
  return (
    <View style={{ padding: 20, paddingTop: 28, paddingBottom: insets.bottom + 20, gap: 16, backgroundColor: t.surface }}>
      <T weight="black" size={24} tight>
        Category
      </T>
      <CategoryPicker value={card.category ?? null} onChange={set} />
      <Button title="Done" onPress={() => router.back()} />
    </View>
  );
}
