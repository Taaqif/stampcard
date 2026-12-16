import { isNewerVersion, LATEST_RELEASE_API, parseLatestRelease, type LatestRelease } from "@stampcard/shared";
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import { createDownloadResumable, getContentUriAsync } from "expo-file-system/legacy";
import { startActivityAsync } from "expo-intent-launcher";
import { useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { kvGet, kvSet } from "./db";
import { getSettings } from "./settings";

/**
 * "Is there a newer release?" Asks GitHub's public releases API directly from the phone, at most hourly (every few
 * minutes while Settings is open, and always right before installing), only when the setting is on. Nothing is sent but the request itself. The result is kept so Settings can show it
 * offline.
 */

export const appVersion = Constants.expoConfig?.version ?? "0.0.0";

/**
 * Builds made by the GitHub release workflow are flagged in app.json (`extra.distribution`). Only those may download
 * and install an update from GitHub: a build that came from a store updates through the store.
 */
export const installsFromGithub = Platform.OS === "android" && Constants.expoConfig?.extra?.distribution === "github";

/** How old a check may be on launch / coming back to the app. (Releases can come several a day.) */
const TTL = 60 * 60 * 1000;
/** How old a check may be when Settings, which shows the result, opens. */
export const SETTINGS_TTL = 5 * 60 * 1000;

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

/**
 * Look for a newer release when the last check is older than `maxAge`. `force` checks now (the "Check now" button,
 * and before installing), even with the setting off. Failures stay quiet.
 */
export async function checkForUpdate(force = false, maxAge = TTL): Promise<void> {
  const s = get();
  if (s.checking || (!force && (!getSettings().updateCheck || Date.now() - s.checkedAt < maxAge))) return;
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

/** How far the download is: bytes so far and in all (`total` null while the size isn't known). */
export type DownloadProgress = { version: string; received: number; total: number | null };

/**
 * Download the release's APK and hand it to Android's installer, which asks for confirmation (and, the first time,
 * for "install unknown apps" for this app). Android only installs it over this app if it is signed with the same key.
 * `onProgress` follows the download.
 */
export async function downloadAndInstall(shown: LatestRelease, onProgress?: (p: DownloadProgress) => void): Promise<void> {
  // The release shown may be out of date by now: install the newest one that has its APK.
  await checkForUpdate(true);
  const fresh = get().latest;
  const release = fresh?.apkUrl && isNewerVersion(fresh.version, shown.version) ? fresh : shown;
  if (!installsFromGithub || !release.apkUrl) throw new Error("No download is available for this build.");
  const dest = new File(Paths.cache, "stampcard-update.apk");
  if (dest.exists) dest.delete();
  onProgress?.({ version: release.version, received: 0, total: null });
  const task = createDownloadResumable(release.apkUrl, dest.uri, {}, (p) =>
    onProgress?.({
      version: release.version,
      received: p.totalBytesWritten,
      total: p.totalBytesExpectedToWrite > 0 ? p.totalBytesExpectedToWrite : null,
    }),
  );
  const result = await task.downloadAsync();
  const file = new File(dest.uri);
  if (!result || result.status !== 200 || !file.exists || file.size < 1_000_000) throw new Error("The download didn't finish. Try again.");
  const data = await getContentUriAsync(file.uri);
  await startActivityAsync("android.intent.action.VIEW", { data, flags: 1, type: "application/vnd.android.package-archive" });
}
