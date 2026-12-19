import { cardForeground, type LogoShape, RECT_RADIUS, RECT_RATIO, resolveLogoShape, SQUARE_RADIUS } from "@stampcard/shared";
import { File } from "expo-file-system";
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
  rectHeight,
}: {
  card: Pick<LocalCard, "name" | "color" | "logoUri" | "textColor"> & { logoShape?: LogoShape };
  size?: number;
  /** Height of a rectangle logo when it should be smaller than `size` (list rows: same width slot for every shape). */
  rectHeight?: number;
  style?: ViewStyle;
  shape?: LogoShape;
  /** Told the logo's width ÷ height once it's known. */
  onRatio?: (ratio: number) => void;
}) {
  const fg = cardForeground(card.color, card.textColor);
  /**
   * The file that failed to draw. Tied to the file, not the component: a new logo (a new file name) is tried straight
   * away, and an error the old image reports late can't hide it.
   */
  const [brokenUri, setBrokenUri] = useState<string | null>(null);
  const broken = !!card.logoUri && brokenUri === card.logoUri;
  /** Tries for the current file: one that's there gets a few more goes (it may have just been written). */
  const [attempt, setAttempt] = useState(0);
  /** Width ÷ height of the logo once loaded: wide or tall logos keep their shape instead of being cropped to a circle. */
  const known = card.logoUri ? ratios.get(card.logoUri) : undefined;
  const [loaded, setLoaded] = useState(known);
  useEffect(() => {
    setAttempt(0);
    setLoaded(card.logoUri ? ratios.get(card.logoUri) : undefined);
  }, [card.logoUri]);
  const failed = (uri: string) => {
    if (uri !== card.logoUri) return;
    let there = false;
    try {
      const f = new File(uri);
      there = f.exists && f.size > 0;
    } catch {
      /* not a file we can check */
    }
    if (there && attempt < 3) setTimeout(() => setAttempt((a) => a + 1), 250 * (attempt + 1));
    else setBrokenUri(uri);
  };
  const initial = card.name.trim().charAt(0).toUpperCase() || "?";
  useEffect(() => {
    if (onRatio && known !== undefined) onRatio(known);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known]);
  if (card.logoUri && !broken) {
    const drawn = resolveLogoShape(shape ?? card.logoShape, known ?? loaded);
    const rect = drawn === "rect";
    const h = rect && rectHeight ? rectHeight : size;
    const w = rect ? h * RECT_RATIO : size;
    const uri = card.logoUri;
    // Circle and square: the logo fills the shape. Rectangle: the logo whole, at its own proportions, as large as
    // fits the 2:1 box, its corners rounded to match (a wordmark is never cut off). Not known yet: the whole box.
    const ratio = known ?? loaded;
    const iw = rect && ratio ? Math.min(w, h * ratio) : w;
    const ih = rect && ratio ? Math.min(h, iw / ratio) : h;
    const radius = drawn === "circle" ? size / 2 : rect ? ih * RECT_RADIUS : size * SQUARE_RADIUS;
    return (
      <View style={[{ width: w, height: h, alignItems: "center", justifyContent: "center" }, style]}>
        <View style={{ width: iw, height: ih, borderRadius: radius, overflow: "hidden" }}>
          {/* Nothing behind the image: an initial there showed through see-through parts of logos as a ghost. */}
          {/* Keyed by file and attempt: a changed logo is a fresh image, never the old one's leftover state. */}
          <Image
            key={`${card.logoUri}#${attempt}`}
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
            onError={() => failed(uri)}
          />
        </View>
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
