import Picker, { HueSlider, Panel1, type ColorFormatsObject } from "reanimated-color-picker";
import { RADIUS } from "@/lib/theme";

/** Saturation/brightness panel and hue slider (reanimated-color-picker); reports #rrggbb as you drag. */
export function ColorPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  return (
    <Picker
      value={value}
      onChangeJS={(c: ColorFormatsObject) => onChange(c.hex.slice(0, 7).toLowerCase())}
      thumbSize={26}
      sliderThickness={30}
      boundedThumb
      style={{ gap: 12 }}
    >
      <Panel1 style={{ height: 168, borderRadius: RADIUS.field }} />
      <HueSlider style={{ borderRadius: RADIUS.field }} />
    </Picker>
  );
}
