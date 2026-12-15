import type { WalletLayout, WalletSort } from "@stampcard/shared";
import { useSyncExternalStore } from "react";
import { kvGet, kvSet } from "./db";

/** A connected server. The bearer token itself lives in SecureStore (see api.ts), never in SQLite. */
export type ServerLink = {
  url: string;
  instanceName: string;
  user: { id: string; name: string; email: string };
  /** `serverTime` from the last successful sync; sent as `since` next time. */
  since: string | null;
  /** The server stopped accepting our token (password reset, signed out everywhere): keep data, ask to reconnect. */
  needsReconnect: boolean;
};

/** How the Android widgets look. Local to this phone (never synced). */
export type WidgetPrefs = {
  /** Wallet widget: where the shown card's colour goes. "none" = a plain white barcode panel. */
  border: "bleed" | "frame" | "background" | "none";
  /** Thickness of the coloured border, in dp (bleed and frame). */
  borderWidth: number;
  /** Print the number under the barcode. */
  showNumber: boolean;
  /** Cards listed under the barcode in the Wallet widget (0 = just the barcode). */
  favourites: number;
  /** Android Wallet widget: the list as logos with names, or as tiles of logo alone on the card's colour. */
  list: "names" | "logos";
  /** Android Wallet widget: list columns. Auto = 3 when the widget is wide enough and every logo is square, else 2. */
  columns: "auto" | 2 | 3;
};
export const WIDGET_DEFAULTS: WidgetPrefs = { border: "bleed", borderWidth: 6, showNumber: true, favourites: 6, list: "names", columns: "auto" };

export type Settings = {
  /** First-launch choice made (local or server). */
  onboarded: boolean;
  layout: WalletLayout;
  sort: WalletSort;
  /** Your name in local mode (shown on the avatar). */
  name: string;
  server: ServerLink | null;
  /** Only what was changed from WIDGET_DEFAULTS; read it through widgetPrefs(). */
  widget: Partial<WidgetPrefs>;
  /** Look on GitHub for a newer release now and then (nothing about you is sent). */
  updateCheck: boolean;
};

const DEFAULTS: Settings = { onboarded: false, layout: "centered", sort: "name", name: "", server: null, widget: {}, updateCheck: true };

function read(): Settings {
  const raw = kvGet("settings");
  if (!raw) return DEFAULTS;
  try {
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULTS;
  }
}

let current: Settings | null = null;
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  return (current ??= read());
}

export const widgetPrefs = (s: Settings = getSettings()): WidgetPrefs => ({ ...WIDGET_DEFAULTS, ...s.widget });

/** Forget the cached copy so the next read comes from SQLite: widgets run in their own JS context. */
export function reloadSettings() {
  current = null;
}

export function updateSettings(patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) {
  const s = getSettings();
  current = { ...s, ...(typeof patch === "function" ? patch(s) : patch) };
  kvSet("settings", JSON.stringify(current));
  listeners.forEach((l) => l());
}

export function updateServer(patch: Partial<ServerLink>) {
  updateSettings((s) => (s.server ? { server: { ...s.server, ...patch } } : {}));
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}
