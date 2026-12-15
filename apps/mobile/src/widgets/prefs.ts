import { WIDGET_DEFAULTS, type WidgetPrefs, widgetPrefs } from "@/lib/settings";
import type { WidgetStyle } from "./android/widgets";
import { widgetOwnPrefs } from "./data";

/** Widget choices as overrides of WIDGET_STYLE: the given ones, else this widget's own, else the app's (Settings). */
export function widgetStyle(opts: { widgetId?: number; prefs?: WidgetPrefs } = {}): Partial<WidgetStyle> {
  const own = opts.prefs ?? (opts.widgetId != null ? widgetOwnPrefs(opts.widgetId) : null);
  // Saved before newer options existed: those take their defaults.
  const w = own ? { ...WIDGET_DEFAULTS, ...own } : widgetPrefs();
  return {
    colour: w.border === "none" ? "frame" : w.border,
    frameWidth: w.border === "none" ? 0 : w.borderWidth,
    showNumber: w.showNumber,
    maxCards: w.favourites,
    list: w.list,
    columns: w.columns,
  };
}
