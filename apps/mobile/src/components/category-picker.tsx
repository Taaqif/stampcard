import { CATEGORY_PRESETS, categoriesOf, normalizeCategory } from "@stampcard/shared";
import * as Haptics from "expo-haptics";
import { Plus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { useCards } from "@/lib/cards";
import { Chip } from "./buttons";
import { Input } from "./form";

/**
 * Pick the card's category: presets and the ones already in use, as chips (tap the chosen one again for none), or
 * type a new one.
 */
export function CategoryPicker({ value, onChange }: { value: string | null; onChange: (v: string | null) => void }) {
  const cards = useCards();
  const used = useMemo(() => categoriesOf(cards), [cards]);
  const options = useMemo(() => {
    const all = [...used, ...CATEGORY_PRESETS.filter((p) => !used.some((u) => u.toLowerCase() === p.toLowerCase()))];
    if (value && !all.includes(value)) all.unshift(value);
    return all;
  }, [used, value]);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const pick = (v: string | null) => {
    void Haptics.selectionAsync();
    onChange(v);
  };
  const commit = () => {
    const v = normalizeCategory(draft, used);
    if (v) pick(v);
    setTyping(false);
    setDraft("");
  };
  return (
    <View style={{ gap: 10 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
        {options.map((c) => (
          <Chip key={c} label={c} active={value === c} onPress={() => pick(value === c ? null : c)} />
        ))}
        <Chip label="New" icon={Plus} active={typing} onPress={() => setTyping((x) => !x)} />
      </ScrollView>
      {typing && (
        <Input
          value={draft}
          onChangeText={setDraft}
          placeholder="Category name"
          autoFocus
          autoCapitalize="sentences"
          maxLength={40}
          returnKeyType="done"
          onSubmitEditing={commit}
          onBlur={commit}
        />
      )}
    </View>
  );
}
