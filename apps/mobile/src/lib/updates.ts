import { isNewerVersion, LATEST_RELEASE_API, parseLatestRelease, type LatestRelease } from "@stampcard/shared";
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import { startActivityAsync } from "expo-intent-launcher";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { kvGet, kvSet } from "./db";
import { getSettings } from "./settings";

/**
 * "Is there a newer release?" Asks GitHub's public releases API directly from the phone, at most twice a day, only
 * when the setting is on. Nothing is sent but the request itself. The result is kept so Settings can show it
 * offline.
 */

export const appVersion = Constants.expoConfig?.version ?? "0.0.0";

/**
 * Builds made by the GitHub release workflow are flagged in app.json (`extra.distribution`). Only those may download
 * and install an update from GitHub: a build that came from a store updates through the store.
 */
export const installsFromGithub = Platform.OS === "android" && Constants.expoConfig?.extra?.distribution === "github";

const TTL = 12 * 60 * 60 * 1000;

type State = { checkedAt: number; latest: LatestRelease | null; checking: boolean };

function read(): State {
  try {
    const raw = kvGet("update");
    if (raw) return { ...(JSON.parse(raw) as Omit<State, "checking">), checking: false };
  } catch {
    /* fall through */
  }
  return { checkedAt: 0, latest: null, checking: false };
}

let state: State | null = null;
const listeners = new Set<() => void>();
const get = () => (state ??= read());
function set(patch: Partial<State>) {
  state = { ...get(), ...patch };
  kvSet("update", JSON.stringify({ checkedAt: state.checkedAt, latest: state.latest }));
  listeners.forEach((l) => l());
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** Look for a newer release. `force` skips the twelve-hour wait (the "Check now" button); failures stay quiet. */
export async function checkForUpdate(force = false): Promise<void> {
  const s = get();
  if (s.checking || (!force && (!getSettings().updateCheck || Date.now() - s.checkedAt < TTL))) return;
  state = { ...s, checking: true };
  listeners.forEach((l) => l());
  try {
    const res = await fetch(LATEST_RELEASE_API, { headers: { accept: "application/vnd.github+json" } });
    if (res.ok) set({ latest: parseLatestRelease(await res.json()), checkedAt: Date.now(), checking: false });
    else set({ checking: false });
  } catch {
    set({ checking: false });
  }
}

export function useUpdateState() {
  const s = useSyncExternalStore(subscribe, get, get);
  const available = s.latest && isNewerVersion(s.latest.version, appVersion) ? s.latest : null;
  return { available, latest: s.latest, checkedAt: s.checkedAt, checking: s.checking };
}

/**
 * Download the release's APK and hand it to Android's installer, which asks for confirmation (and, the first time,
 * for "install unknown apps" for this app). Android only installs it over this app if it is signed with the same key.
 */
export async function downloadAndInstall(release: LatestRelease): Promise<void> {
  if (!installsFromGithub || !release.apkUrl) throw new Error("No download is available for this build.");
  const dest = new File(Paths.cache, "stampcard-update.apk");
  if (dest.exists) dest.delete();
  const file = await File.downloadFileAsync(release.apkUrl, dest);
  if (!file.exists || file.size < 1_000_000) throw new Error("The download didn't finish. Try again.");
  const data = await getContentUriAsync(file.uri);
  await startActivityAsync("android.intent.action.VIEW", { data, flags: 1, type: "application/vnd.android.package-archive" });
}
