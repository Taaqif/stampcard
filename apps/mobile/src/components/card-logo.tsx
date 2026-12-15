import { readableOn } from "@stampcard/shared";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { View, type ViewStyle } from "react-native";
import type { LocalCard } from "@/lib/cards";
import { T } from "./text";

/** Width ÷ height of each logo file seen (a file's name changes with the logo): its shape from the first frame. */
const ratios = new Map<string, number>();

/** Round badge: the card's logo, or its initial in a ring like a stamp (same as the web). */
export function CardLogo({
  card,
  size = 48,
  style,
}: {
  card: Pick<LocalCard, "name" | "color" | "logoUri">;
  size?: number;
  style?: ViewStyle;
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
  if (card.logoUri && !broken) {
    const round = ratio > 0.85 && ratio < 1.2;
    return (
      <View
        style={[
          {
            // The box takes the logo's own shape, so no white shows round it (it read as a border).
            width: round ? size : size * Math.min(Math.max(ratio, 0.6), 2.2),
            height: size,
            borderRadius: round ? size / 2 : size * 0.24,
            backgroundColor: "#fff",
            overflow: "hidden",
          },
          style,
        ]}
      >
        {/* Behind the image: shows through if the logo is blank or fully transparent. */}
        <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center" }}>
          <T weight="black" size={size * 0.42} color="#111" style={{ lineHeight: size * 0.5 }}>
            {initial}
          </T>
        </View>
        <Image
          source={{ uri: card.logoUri }}
          style={{ width: "100%", height: "100%" }}
          contentFit={round ? "cover" : "contain"}
          transition={0}
          onLoad={(e) => {
            if (!e.source.width || !e.source.height || !card.logoUri) return;
            const r = e.source.width / e.source.height;
            ratios.set(card.logoUri, r);
            setLoaded(r);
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
