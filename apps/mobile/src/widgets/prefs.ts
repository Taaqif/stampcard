import { WIDGET_DEFAULTS, type WidgetPrefs, widgetPrefs } from "@/lib/settings";
import type { WidgetStyle } from "./android/widgets";
import { widgetOwnPrefs } from "./data";

/** Widget choices as overrides of WIDGET_STYLE: the given ones, else this widget's own, else the app's (Settings). */
export function widgetStyle(opts: { widgetId?: number; prefs?: WidgetPrefs } = {}): Partial<WidgetStyle> {
  const own = opts.prefs ?? (opts.widgetId != null ? widgetOwnPrefs(opts.widgetId) : null);
  // Saved before newer options existed: those take their defaults.
  const w = own ? { ...WIDGET_DEFAULTS, ...own } : widgetPrefs();
  return {
    // "frame" is no longer offered: widgets set up with it get the colour top. Border width is fixed (WIDGET_STYLE).
    colour: w.border === "none" ? "frame" : w.border === "frame" ? "bleed" : w.border,
    ...(w.border === "none" ? { frameWidth: 0 } : {}),
    showNumber: w.showNumber,
    maxRows: Math.max(1, w.rows),
    maxCards: w.limit > 0 ? w.limit : 999,
    columns: w.columns,
  };
}
