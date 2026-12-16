import { type LogoShape, readableOn, resolveLogoShape } from "@stampcard/shared";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { View, type ViewStyle } from "react-native";
import type { LocalCard } from "@/lib/cards";
import { T } from "./text";

/** Width ÷ height of each logo file seen (a file's name changes with the logo): its shape from the first frame. */
const ratios = new Map<string, number>();

/** Width ÷ height of a logo file, if it has been drawn already. */
export const knownLogoRatio = (uri: string | null | undefined) => (uri ? ratios.get(uri) : undefined);

/**
 * The card's logo in its shape (the card's choice, or the best guess: circle for square-ish logos, the logo's own
 * proportions otherwise), or its initial in a ring like a stamp (same as the web). `shape` overrides the card's.
 */
export function CardLogo({
  card,
  size = 48,
  style,
  shape,
  onRatio,
}: {
  card: Pick<LocalCard, "name" | "color" | "logoUri"> & { logoShape?: LogoShape };
  size?: number;
  style?: ViewStyle;
  shape?: LogoShape;
  /** Told the logo's width ÷ height once it's known. */
  onRatio?: (ratio: number) => void;
}) {
  const fg = readableOn(card.color);
  const [broken, setBroken] = useState(false);
  /** Width ÷ height of the logo once loaded: wide or tall logos keep their shape instead of being cropped to a circle. */
  const known = card.logoUri ? ratios.get(card.logoUri) : undefined;
  const [loaded, setLoaded] = useState(known);
  // A new logo: start from what's known about it (or nothing yet) rather than the previous logo's shape.
  const ratio = known ?? loaded ?? 1;
  useEffect(() => {
    setBroken(false);
    setLoaded(card.logoUri ? ratios.get(card.logoUri) : undefined);
  }, [card.logoUri]);
  const initial = card.name.trim().charAt(0).toUpperCase() || "?";
  useEffect(() => {
    if (onRatio && known !== undefined) onRatio(known);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known]);
  if (card.logoUri && !broken) {
    const drawn = resolveLogoShape(shape ?? card.logoShape, known ?? loaded);
    const rect = drawn === "rect";
    return (
      <View
        style={[
          {
            // Rectangle: the box takes the logo's own shape, so no white shows round it (it read as a border).
            // Circle and rounded: a square the logo fills.
            width: rect ? size * Math.min(Math.max(ratio, 0.6), 3) : size,
            height: size,
            borderRadius: drawn === "circle" ? size / 2 : drawn === "rounded" ? size * 0.24 : size * 0.16,
            // No background: white behind the logo bled out at the rounded edges as a faint ring.
            overflow: "hidden",
          },
          style,
        ]}
      >
        {/* Nothing behind the image: an initial there showed through see-through parts of logos as a ghost. */}
        <Image
          source={{ uri: card.logoUri }}
          style={{ width: "100%", height: "100%" }}
          contentFit={rect ? "contain" : "cover"}
          transition={0}
          onLoad={(e) => {
            if (!e.source.width || !e.source.height || !card.logoUri) return;
            const r = e.source.width / e.source.height;
            ratios.set(card.logoUri, r);
            setLoaded(r);
            onRatio?.(r);
          }}
          onError={() => setBroken(true)}
        />
      </View>
    );
  }
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: fg, alignItems: "center", justifyContent: "center" },
        style,
      ]}
    >
      <T weight="black" size={size * 0.42} color={fg} style={{ lineHeight: size * 0.5 }}>
        {initial}
      </T>
    </View>
  );
}
