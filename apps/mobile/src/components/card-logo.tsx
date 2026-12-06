import { readableOn } from "@stampcard/shared";
import { Image } from "expo-image";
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
  if (card.logoUri) {
    return (
      <View
        style={[
          { width: size, height: size, borderRadius: size / 2, backgroundColor: "#fff", overflow: "hidden", borderWidth: 2, borderColor: "rgba(255,255,255,0.8)" },
          style,
        ]}
      >
        <Image source={{ uri: card.logoUri }} style={{ width: "100%", height: "100%" }} contentFit="cover" transition={0} />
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
        {card.name.trim().charAt(0).toUpperCase() || "?"}
      </T>
    </View>
  );
}
