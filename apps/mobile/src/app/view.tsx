import type { WalletLayout, WalletSort } from "@stampcard/shared";
import * as Haptics from "expo-haptics";
import { Check, LayoutGrid, LayoutList, SquareUser } from "lucide-react-native";
import { Pressable, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "@/components/text";
import { can, updateSettings, useSettings } from "@/lib/settings";
import { refreshWidgets } from "@/widgets/refresh";
import { useTheme } from "@/lib/theme";

const LAYOUTS: { value: WalletLayout; label: string; icon: typeof LayoutGrid }[] = [
  { value: "centered", label: "Centered", icon: LayoutGrid },
  { value: "card", label: "Card", icon: SquareUser },
  { value: "list", label: "List", icon: LayoutList },
];
const SORTS: { value: WalletSort; label: string }[] = [
  { value: "name", label: "A–Z" },
  { value: "recent", label: "Recently used" },
  { value: "custom", label: "Custom" },
];

/** Layout, sort and grouping, as a native sheet over the wallet. */
export default function ViewOptions() {
  const s = useSettings();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const pick = (patch: Parameters<typeof updateSettings>[0]) => {
    void Haptics.selectionAsync();
    updateSettings(patch);
    // The widgets list cards in the app's order.
    if ("sort" in patch || "group" in patch) refreshWidgets();
  };
  return (
    <View style={{ padding: 20, paddingTop: 28, paddingBottom: insets.bottom + 20, gap: 10, backgroundColor: t.surface }}>
      <T weight="extrabold" size={12} color={t.muted} style={{ letterSpacing: 2.4, textTransform: "uppercase" }}>
        Layout
      </T>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {LAYOUTS.map(({ value, label, icon: Icon }) => {
          const active = s.layout === value;
          return (
            <Pressable
              key={value}
              onPress={() => pick({ layout: value })}
              style={{ flex: 1, alignItems: "center", gap: 8, paddingVertical: 16, borderRadius: 18, backgroundColor: active ? t.primary : t.subtle }}
            >
              <Icon size={22} color={active ? t.primaryText : t.text} />
              <T weight="bold" size={14} color={active ? t.primaryText : t.text}>
                {label}
              </T>
            </Pressable>
          );
        })}
      </View>
      <T weight="extrabold" size={12} color={t.muted} style={{ letterSpacing: 2.4, textTransform: "uppercase", marginTop: 14 }}>
        Sort
      </T>
      {SORTS.filter((o) => o.value !== "custom" || can("cardOrder", s)).map(({ value, label }) => (
        <Pressable key={value} onPress={() => pick({ sort: value })} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 12, paddingHorizontal: 4 }}>
          <View style={{ flex: 1 }}>
            <T weight="semibold" size={16}>
              {label}
            </T>
            {value === "custom" && (
              <T size={13} color={t.muted}>
                Hold a card in your list and drag it to reorder.
              </T>
            )}
          </View>
          {(s.sort === value || (value === "name" && s.sort === "custom" && !can("cardOrder", s))) && <Check size={20} color={t.text} strokeWidth={3} />}
        </Pressable>
      ))}
      {can("categories", s) && (
        <Pressable
          onPress={() => pick({ group: !s.group })}
          style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, paddingVertical: 8, paddingHorizontal: 4 }}
          accessibilityRole="switch"
          accessibilityState={{ checked: s.group }}
        >
          <View style={{ flex: 1 }}>
            <T weight="semibold" size={16}>
              Group by category
            </T>
            <T size={13} color={t.muted}>
              Favourites stay at the top. Cards keep this order inside each group.
            </T>
          </View>
          <Switch value={s.group} onValueChange={(group) => pick({ group })} />
        </Pressable>
      )}
    </View>
  );
}
