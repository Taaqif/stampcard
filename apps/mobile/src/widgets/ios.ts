import { readableOn } from "@stampcard/shared";
import { Platform } from "react-native";
import { getCards } from "@/lib/cards";
import { getSettings } from "@/lib/settings";
import { sortCards } from "@/lib/sort";

export const APP_GROUP = "group.io.github.taaqif.stampcard";

/**
 * iOS widgets can't run our JS, so the app hands them a small snapshot through the shared App Group
 * (read by targets/widget/*.swift): every card's name, colours, number and barcode type, favourites first.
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
    }));
    const storage = new ExtensionStorage(APP_GROUP);
    storage.set("cards", JSON.stringify(snapshot));
    ExtensionStorage.reloadWidget();
  } catch {
    /* widget extension not installed (e.g. Expo Go) */
  }
}
