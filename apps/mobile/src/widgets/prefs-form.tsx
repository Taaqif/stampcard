import { Minus, Plus } from "lucide-react-native";
import { Platform, Pressable, Switch, View } from "react-native";
import { Chip } from "@/components/buttons";
import { Field } from "@/components/form";
import { T } from "@/components/text";
import type { WidgetPrefs } from "@/lib/settings";
import { useTheme } from "@/lib/theme";

/** Rows the large iOS widget has room for (it doesn't scroll); Android scrolls, so more. */
const MAX_ROWS = Platform.OS === "ios" ? 3 : 6;
const LIMITS = [0, 8, 12, 16, 24];

/** The Wallet widget's options. Used by Settings (every widget) and by a widget's own long-press Settings screen. */
export function WidgetPrefsForm({ value: w, onChange, numberHint }: { value: WidgetPrefs; onChange: (patch: Partial<WidgetPrefs>) => void; numberHint: string }) {
  const t = useTheme();
  return (
    <>
      <Field label="Border" hint="Where the card's colour goes around the barcode.">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label="Colour top" active={w.border === "bleed" || w.border === "frame"} onPress={() => onChange({ border: "bleed" })} />
          <Chip label="Whole widget" active={w.border === "background"} onPress={() => onChange({ border: "background" })} />
          <Chip label="None" active={w.border === "none"} onPress={() => onChange({ border: "none" })} />
        </View>
      </Field>
      <Field
        label="Rows of cards"
        hint={
          Platform.OS === "ios"
            ? "Rows of cards under the barcode in the large widget."
            : "Rows of cards in view under the barcode; scroll for the rest. Fewer when the barcode would get too small."
        }
      >
        <Stepper value={Math.min(Math.max(1, w.rows), MAX_ROWS)} min={1} max={MAX_ROWS} onChange={(v) => onChange({ rows: v })} />
      </Field>
      <Field
        label="Columns"
        hint={
          w.columns === "auto"
            ? "Three or four when the widget is wide enough and every logo is square, otherwise two."
            : Platform.OS === "ios"
              ? "In the large widget."
              : "Fewer when the widget is too narrow for them."
        }
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label="Auto" active={w.columns === "auto"} onPress={() => onChange({ columns: "auto" })} />
          <Chip label="2" active={w.columns === 2} onPress={() => onChange({ columns: 2 })} />
          <Chip label="3" active={w.columns === 3} onPress={() => onChange({ columns: 3 })} />
          <Chip label="4" active={w.columns === 4} onPress={() => onChange({ columns: 4 })} />
        </View>
      </Field>
      <Field label="Most cards" hint="The widget lists your first cards in the app's order, favourites first, up to this many.">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {LIMITS.map((n) => (
            <Chip key={n} label={n ? String(n) : "All"} active={w.limit === n} onPress={() => onChange({ limit: n })} />
          ))}
        </View>
      </Field>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T weight="bold" size={16}>
            Number under the barcode
          </T>
          <T size={13} color={t.muted}>
            {numberHint}
          </T>
        </View>
        <Switch value={w.showNumber} onValueChange={(v) => onChange({ showNumber: v })} />
      </View>
    </>
  );
}

export function Stepper({ value, min, max, unit, onChange }: { value: number; min: number; max: number; unit?: string; onChange: (v: number) => void }) {
  const t = useTheme();
  const btn = (Icon: typeof Plus, label: string, next: number, off: boolean) => (
    <Pressable
      onPress={() => onChange(next)}
      disabled={off}
      accessibilityLabel={label}
      style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center", opacity: off ? 0.35 : 1 }}
    >
      <Icon size={20} color={t.text} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      {btn(Minus, "Less", value - 1, value <= min)}
      <T weight="black" size={22} tight style={{ minWidth: 56, textAlign: "center" }}>
        {value}
        {unit ? ` ${unit}` : ""}
      </T>
      {btn(Plus, "More", value + 1, value >= max)}
    </View>
  );
}
