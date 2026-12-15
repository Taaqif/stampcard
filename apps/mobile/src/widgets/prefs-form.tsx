import { Minus, Plus } from "lucide-react-native";
import { Platform, Pressable, Switch, View } from "react-native";
import { Chip } from "@/components/buttons";
import { Field } from "@/components/form";
import { T } from "@/components/text";
import type { WidgetPrefs } from "@/lib/settings";
import { useTheme } from "@/lib/theme";

/** The Wallet widget's options. Used by Settings (every widget) and by a widget's own long-press Settings screen. */
export function WidgetPrefsForm({ value: w, onChange, numberHint }: { value: WidgetPrefs; onChange: (patch: Partial<WidgetPrefs>) => void; numberHint: string }) {
  const t = useTheme();
  return (
    <>
      <Field label="Border" hint="Where the card's colour goes around the barcode.">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Chip label="Colour top" active={w.border === "bleed"} onPress={() => onChange({ border: "bleed" })} />
          <Chip label="Frame" active={w.border === "frame"} onPress={() => onChange({ border: "frame" })} />
          <Chip label="Whole widget" active={w.border === "background"} onPress={() => onChange({ border: "background" })} />
          <Chip label="None" active={w.border === "none"} onPress={() => onChange({ border: "none" })} />
        </View>
      </Field>
      {(w.border === "bleed" || w.border === "frame") && (
        <Field label="Border width">
          <Stepper value={w.borderWidth} min={2} max={12} unit="dp" onChange={(v) => onChange({ borderWidth: v })} />
        </Field>
      )}
      <Field label="Cards shown" hint={Platform.OS === "ios" ? "Listed under the barcode in the large widget. Zero leaves just the barcode." : "Listed under the barcode. Zero leaves just the barcode."}>
        <Stepper value={w.favourites} min={0} max={6} onChange={(v) => onChange({ favourites: v })} />
      </Field>
      {w.favourites > 0 && (
        <>
          <Field label="Card list" hint={w.list === "logos" ? "Each card as its logo on its own colour. Cards without a logo show their name." : "Each card's logo and name."}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Chip label="Logos and names" active={w.list === "names"} onPress={() => onChange({ list: "names" })} />
              <Chip label="Logo tiles" active={w.list === "logos"} onPress={() => onChange({ list: "logos" })} />
            </View>
          </Field>
          <Field
            label="Columns"
            hint={
              w.columns === "auto"
                ? "Three when the widget is wide enough and every logo is square, otherwise two."
                : Platform.OS === "ios"
                  ? "In the large widget."
                  : "Narrow widgets always use one."
            }
          >
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Chip label="Auto" active={w.columns === "auto"} onPress={() => onChange({ columns: "auto" })} />
              <Chip label="2" active={w.columns === 2} onPress={() => onChange({ columns: 2 })} />
              <Chip label="3" active={w.columns === 3} onPress={() => onChange({ columns: 3 })} />
            </View>
          </Field>
        </>
      )}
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
