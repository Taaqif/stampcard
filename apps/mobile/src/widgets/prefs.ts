import { widgetPrefs } from "@/lib/settings";
import type { WidgetStyle } from "./android/widgets";

/** The user's widget choices (Settings → Home screen widgets) as overrides of WIDGET_STYLE. */
export function widgetStyle(): Partial<WidgetStyle> {
  const w = widgetPrefs();
  return {
    colour: w.border === "none" ? "frame" : w.border,
    frameWidth: w.border === "none" ? 0 : w.borderWidth,
    showNumber: w.showNumber,
    maxCards: w.favourites,
  };
}
