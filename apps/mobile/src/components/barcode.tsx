import type { BarcodeFormat } from "@stampcard/shared";
import { useMemo } from "react";
import { View, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";
import { renderBarcode } from "@/lib/barcode";
import { T } from "./text";

type Props = {
  format: BarcodeFormat;
  value: string;
  /** Scannable size: the box width the code may use. Height follows the code's own aspect ratio. */
  width: number;
  /** Cap the height (tall PDF417 / square codes on short screens). */
  maxHeight?: number;
  retailText?: boolean;
  /** Decorative preview tinted in this colour. */
  color?: string;
  /** Fill exactly width × height, ignoring aspect (tile previews only — never for scanning). */
  stretchHeight?: number;
  style?: ViewStyle;
};

export function Barcode({ format, value, width, maxHeight, retailText, color, stretchHeight, style }: Props) {
  const r = useMemo(() => renderBarcode(format, value, { retailText, color }), [format, value, retailText, color]);
  if ("error" in r) {
    if (color) return null;
    return (
      <View style={[{ borderWidth: 1.5, borderStyle: "dashed", borderColor: "#fca5a5", borderRadius: 14, padding: 16, width }, style]}>
        <T weight="medium" size={13} color="#dc2626" style={{ textAlign: "center" }}>
          Couldn't draw this barcode: {r.error}
        </T>
      </View>
    );
  }
  if (stretchHeight) {
    const xml = r.svg.replace("<svg ", '<svg preserveAspectRatio="none" ');
    return <SvgXml xml={xml} width={width} height={stretchHeight} style={style} />;
  }
  // Linear codes: never wider than 2× natural size (short EAN-8s would balloon); square codes: sized by the box.
  let w = r.is2d ? width : Math.min(width, r.width * 2);
  let h = (w * r.height) / r.width;
  if (maxHeight && h > maxHeight) {
    h = maxHeight;
    w = (h * r.width) / r.height;
  }
  return <SvgXml xml={r.svg} width={w} height={h} style={style} accessibilityLabel={`${format} barcode`} />;
}
