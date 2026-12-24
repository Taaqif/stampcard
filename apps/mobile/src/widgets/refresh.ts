import { Platform } from "react-native";
import { refreshIosWidgets } from "./ios";

let timer: ReturnType<typeof setTimeout> | null = null;

/** Redraw home-screen widgets after cards change (debounced; a no-op when there are none). */
export function refreshWidgets() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (Platform.OS === "android") {
      // Lazy: keeps the Android-only module out of the iOS start-up path.
      const { requestWidgetUpdate } = require("react-native-android-widget") as typeof import("react-native-android-widget");
      const { renderAndroidWidget } = require("./android/task-handler") as typeof import("./android/task-handler");
      const redraw = () => {
        for (const widgetName of ["Card", "Favourites"]) void requestWidgetUpdate({ widgetName, renderWidget: renderAndroidWidget }).catch(() => {});
      };
      redraw();
      // Small logo copies for quick redraws from a widget tap; redraw again if any were made.
      const { prepareWidgetThumbs } = require("./logo-thumbs") as typeof import("./logo-thumbs");
      const { readWidgetThumbs } = require("./data") as typeof import("./data");
      const before = JSON.stringify(readWidgetThumbs());
      void prepareWidgetThumbs().then(() => {
        if (JSON.stringify(readWidgetThumbs()) !== before) redraw();
      });
    } else if (Platform.OS === "ios") {
      refreshIosWidgets();
    }
  }, 300);
}
