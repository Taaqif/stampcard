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

export type Settings = {
  /** First-launch choice made (local or server). */
  onboarded: boolean;
  layout: WalletLayout;
  sort: WalletSort;
  /** Your name in local mode (shown on the avatar). */
  name: string;
  server: ServerLink | null;
};

const DEFAULTS: Settings = { onboarded: false, layout: "centered", sort: "name", name: "", server: null };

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
