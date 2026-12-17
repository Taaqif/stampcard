import { useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { WidgetPreview } from "react-native-android-widget";
import { T } from "@/components/text";
import { type LocalCard, useCards } from "@/lib/cards";
import { useSettings, type WidgetPrefs } from "@/lib/settings";
import { useTheme } from "@/lib/theme";
import { widgetCards } from "../data";
import { widgetStyle } from "../prefs";
import { FavouritesWidget, SELECT } from "./widgets";

const sample = (id: string, name: string, color: string, number: string, format: LocalCard["barcodeFormat"], favorite = true): LocalCard => ({
  id,
  ownerId: "me",
  ownerName: "",
  isOwner: true,
  name,
  number,
  barcodeFormat: format,
  color,
  notes: "",
  website: "",
  expiresOn: null,
  logoShape: "auto",
  fields: [],
  favorite,
  archived: false,
  sharedWithHousehold: false,
  hasLogo: false,
  lastUsedAt: null,
  createdAt: "",
  updatedAt: "",
  logoUri: null,
});

/** Shown until the user has cards of their own. */
const SAMPLES = [
  sample("s1", "Bean & Bloom", "#6F4E37", "2798848864516", "EAN_13"),
  sample("s2", "Fresh Fields", "#1F8A4C", "4006381333931", "EAN_13"),
  sample("s3", "Skyline Air", "#1D4ED8", "SKY20417733", "CODE_128"),
  sample("s4", "Bookworm", "#B45309", "9780306406157", "EAN_13"),
  sample("s5", "Pet Planet", "#BE185D", "0360002914527", "EAN_13"),
  sample("s6", "Gym 24", "#111827", "GYM-5510-2291", "CODE_128"),
];

/**
 * The Wallet widget as it will look with the chosen settings. Drawn by the same code as the real widget (the
 * library's WidgetPreview renders it with normal views), with your own cards when you have some. Tapping a card
 * switches the barcode, like the real thing.
 */
export function WidgetPrefsPreview({ prefs, size }: { prefs?: WidgetPrefs; size?: { width: number; height: number } } = {}) {
  const t = useTheme();
  const { width: screen } = useWindowDimensions();
  useSettings(); // redraw as the settings change
  const mine = useCards().length > 0;
  const cards = mine ? widgetCards().cards : SAMPLES;
  const [picked, setPicked] = useState<string | null>(null);
  const shown = cards.find((c) => c.id === picked) ?? cards[0] ?? null;
  // A given size (the real widget's) is scaled down to fit, keeping its shape.
  const room = screen - 64;
  const fit = size ? Math.min(1, room / size.width) : 1;
  const width = size ? Math.round(size.width * fit) : Math.min(320, room);
  const height = size ? Math.round(size.height * fit) : 300;
  return (
    <View style={{ alignItems: "center", gap: 10 }}>
      <WidgetPreview
        width={width}
        height={height}
        onClick={({ clickAction, clickActionData }) => {
          if (clickAction === SELECT && typeof clickActionData?.id === "string") setPicked(clickActionData.id);
        }}
        renderWidget={({ width: w, height: h }) => (
          <FavouritesWidget shown={shown} cards={cards} width={w} height={h} dark={t.scheme === "dark"} style={widgetStyle({ prefs })} />
        )}
      />
      <T size={12} color={t.muted}>
        {mine ? "Preview with your cards. Tap one to switch the barcode." : "Preview with sample cards: yours show once you add some."}
      </T>
    </View>
  );
}
