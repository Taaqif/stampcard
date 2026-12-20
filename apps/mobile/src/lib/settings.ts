import type { WalletLayout, WalletSort } from "@stampcard/shared";
import { type Capability, type Compatibility, compatibility, serverCan } from "@stampcard/shared";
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
  /** The server's version and API level, as last read (see sync.ts: refreshed now and then while syncing). */
  serverVersion?: string;
  apiLevel?: number;
  /** What the server supports, as last read (undefined: not read yet, or a server older than the list). */
  capabilities?: string[];
};

/** How the Android widgets look. Local to this phone (never synced). */
export type WidgetPrefs = {
  /** Favourites widget: where the shown card's colour goes. "none" = a plain white barcode panel. ("frame" is no
   * longer offered; saved ones show as "bleed".) */
  border: "bleed" | "frame" | "background" | "none";
  /** No longer set by the user (the widgets use a fixed width); kept so older saved settings still parse. */
  borderWidth: number;
  /** Print the number under the barcode. */
  showNumber: boolean;
  /** No longer a setting (replaced by rows); kept so older saved settings still parse. */
  favourites: number;
  /** Cards widget: rows of cards in view under the barcode (at least 1); the list scrolls to the rest on Android. */
  rows: number;
  /** Cards widget: most cards it lists (0 = all of them). */
  limit: number;
  /** Wallet widget: list columns. Auto = 3 or 4 when the widget is wide enough and every logo is square, else 2. */
  columns: "auto" | 2 | 3 | 4;
};
export const WIDGET_DEFAULTS: WidgetPrefs = { border: "bleed", borderWidth: 6, showNumber: true, favourites: 6, rows: 2, limit: 0, columns: "auto" };

export type Settings = {
  /** First-launch choice made (local or server). */
  onboarded: boolean;
  layout: WalletLayout;
  sort: WalletSort;
  /** Show the cards in groups by category (favourites still first). Per device, like the sort. */
  group: boolean;
  /** Your name in local mode (shown on the avatar). */
  name: string;
  server: ServerLink | null;
  /** Only what was changed from WIDGET_DEFAULTS; read it through widgetPrefs(). */
  widget: Partial<WidgetPrefs>;
  /** Look on GitHub for a newer release now and then (nothing about you is sent). */
  updateCheck: boolean;
  /** The custom order (drag to reorder): card ids, first first. Synced with the account (newest change wins). */
  cardOrder: CardOrder;
};

export type CardOrder = { ids: string[]; at: string | null; /** Changed here, not yet sent to the server. */ dirty: boolean };

const DEFAULTS: Settings = { onboarded: false, layout: "list", sort: "name", group: false, name: "", server: null, widget: {}, updateCheck: true, cardOrder: { ids: [], at: null, dirty: false } };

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

/** Whether the connected server and this app understand each other (always fine with no server). */
export function serverCompatibility(server: ServerLink | null | undefined): Compatibility {
  return server && server.apiLevel !== undefined ? compatibility(server.apiLevel) : { ok: true };
}

/** Save a new custom order (after a drag) and switch the wallet to it. */
export function setCardOrder(ids: string[]) {
  updateSettings({ sort: "custom", cardOrder: { ids, at: new Date().toISOString(), dirty: true } });
}

/**
 * Whether a feature is on: always with no server (everything is local), else only when the server supports it,
 * so nothing is set here that would silently fail to sync.
 */
export function can(c: Capability, s: Settings = getSettings()) {
  return !s.server || serverCan(s.server.capabilities, c);
}
