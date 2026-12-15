import { readableOn } from "@stampcard/shared";
import { Platform } from "react-native";
import { retailBars } from "@/lib/barcode";
import { getCards } from "@/lib/cards";
import { getSettings, widgetPrefs } from "@/lib/settings";
import { sortCards } from "@/lib/sort";

export const APP_GROUP = "group.io.github.taaqif.stampcard";

/**
 * iOS widgets can't run our JS, so the app hands them a small snapshot through the shared App Group
 * (read by targets/widget/*.swift): every card's name, colours, number and barcode type, favourites first, and the
 * user's widget look.
 */
export function refreshIosWidgets() {
  if (Platform.OS !== "ios") return;
  try {
    const { ExtensionStorage } = require("@bacons/apple-targets") as typeof import("@bacons/apple-targets");
    const cards = [...getCards()].sort(sortCards(getSettings().sort));
    const ordered = [...cards.filter((c) => c.favorite), ...cards.filter((c) => !c.favorite)];
    const snapshot = ordered.slice(0, 50).map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      fg: readableOn(c.color),
      number: c.number,
      format: c.barcodeFormat ?? "",
      favorite: c.favorite ? 1 : 0,
      // EAN/UPC as geometry: Core Image can't draw them, so the widget draws the bars and digits itself.
      bars: c.barcodeFormat ? retailBars(c.barcodeFormat, c.number) : null,
    }));
    const storage = new ExtensionStorage(APP_GROUP);
    storage.set("cards", JSON.stringify(snapshot));
    // Look of the widgets (Settings → Wallet widget): border, number, how many cards.
    storage.set("prefs", JSON.stringify(widgetPrefs()));
    ExtensionStorage.reloadWidget();
  } catch {
    /* widget extension not installed (e.g. Expo Go) */
  }
}
