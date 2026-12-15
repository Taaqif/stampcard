import { readableOn } from "@stampcard/shared";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { View, type ViewStyle } from "react-native";
import type { LocalCard } from "@/lib/cards";
import { T } from "./text";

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
  const [ratio, setRatio] = useState(1);
  useEffect(() => {
    setBroken(false);
    setRatio(1);
  }, [card.logoUri]);
  const initial = card.name.trim().charAt(0).toUpperCase() || "?";
  if (card.logoUri && !broken) {
    const round = ratio > 0.85 && ratio < 1.2;
    return (
      <View
        style={[
          {
            width: ratio > 1.2 ? size * Math.min(ratio, 2.2) : size,
            height: size,
            borderRadius: round ? size / 2 : size * 0.24,
            backgroundColor: "#fff",
            overflow: "hidden",
            borderWidth: 2,
            borderColor: "#fff",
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
          style={{ width: "100%", height: "100%", padding: round ? 0 : size * 0.06 }}
          contentFit={round ? "cover" : "contain"}
          transition={0}
          onLoad={(e) => e.source.width && e.source.height && setRatio(e.source.width / e.source.height)}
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
