import { cardForeground, formatCardNumber, resolveLogoShape } from "@stampcard/shared";
import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { linearBars } from "@/lib/barcode";
import { getCards, type LocalCard } from "@/lib/cards";
import { getSettings, widgetPrefs } from "@/lib/settings";
import { sortCards } from "@/lib/sort";
import { widgetLogo } from "./data";

export const APP_GROUP = "group.io.github.taaqif.stampcard";

/**
 * iOS widgets can't run our JS, so the app hands them a small snapshot through the shared App Group
 * (read by targets/widget/*.swift): every card's name, colours, number and barcode type, favourites first, and the
 * user's widget look. Logos are copied into the group's folder (logos/), which the widget can read.
 */
export function refreshIosWidgets() {
  if (Platform.OS !== "ios") return;
  try {
    const { ExtensionStorage } = require("@bacons/apple-targets") as typeof import("@bacons/apple-targets");
    const cards = getCards().filter((c) => !c.archived).sort(sortCards(getSettings().sort));
    const ordered = [...cards.filter((c) => c.favorite), ...cards.filter((c) => !c.favorite)];
    const listed = ordered.slice(0, 50);
    const logos = syncLogos(listed);
    const snapshot = listed.map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color,
      fg: cardForeground(c.color, c.textColor),
      number: c.number,
      format: c.barcodeFormat ?? "",
      favorite: c.favorite ? 1 : 0,
      // Linear codes as geometry: the widget draws the bars itself (Core Image only does a few formats).
      bars: c.barcodeFormat ? linearBars(c.barcodeFormat, c.number) : null,
      // The number as printed under the barcode (grouped like the app and the Android widget).
      display: formatCardNumber(c.number, c.barcodeFormat),
      // File name in the group's logos/ folder, and its width ÷ height.
      logo: logos.get(c.id) ?? null,
      logoRatio: logos.has(c.id) ? (widgetLogo(c)?.ratio ?? 1) : null,
      // circle | rounded | rect: the card's choice, or the best guess (as the app draws it).
      logoShape: resolveLogoShape(c.logoShape, widgetLogo(c)?.ratio),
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

/**
 * Mirror the listed cards' logo files into the App Group's logos/ folder (the app's own files are out of the
 * widget's reach) and remove ones no longer used. Logo files get a new name whenever a logo changes, so a file
 * already there is current. Returns card id → file name.
 */
function syncLogos(cards: LocalCard[]): Map<string, string> {
  const out = new Map<string, string>();
  const container = Paths.appleSharedContainers[APP_GROUP];
  if (!container) return out;
  const dir = new Directory(container, "logos");
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  for (const c of cards) {
    if (!c.logoUri) continue;
    try {
      const src = new File(c.logoUri);
      if (!src.exists) continue;
      const dest = new File(dir, src.name);
      if (!dest.exists) src.copy(dest);
      out.set(c.id, src.name);
    } catch {
      /* skip this logo */
    }
  }
  const used = new Set(out.values());
  for (const f of dir.list()) {
    if (f instanceof File && !used.has(f.name)) {
      try {
        f.delete();
      } catch {
        /* next time */
      }
    }
  }
  return out;
}
