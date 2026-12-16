import { isNewerVersion, isReleaseVersion, LATEST_RELEASE_API, parseLatestRelease, type LatestRelease } from "@stampcard/shared";
import { env } from "../env";
import { VERSION } from "../version";

/**
 * Is there a newer release on GitHub? Asked at most hourly (releases can come several a day; well inside GitHub's
 * limit of 60 unauthenticated requests an hour), only for admins looking at the web app, and only
 * when this server is itself a release build (a Docker image of a v1.2.3 release: not `main`, not a source checkout).
 */
const TTL = 60 * 60 * 1000;
let cache: { at: number; latest: LatestRelease | null } | null = null;

export type UpdateStatus = { enabled: boolean; current: string; latest: LatestRelease | null; available: boolean };

export async function updateStatus(): Promise<UpdateStatus> {
  const enabled = env.UPDATE_CHECK_ENABLED && !!process.env.APP_VERSION && isReleaseVersion(VERSION);
  if (!enabled) return { enabled: false, current: VERSION, latest: null, available: false };
  if (!cache || Date.now() - cache.at > TTL) {
    let latest: LatestRelease | null = cache?.latest ?? null;
    try {
      const res = await fetch(LATEST_RELEASE_API, {
        headers: { accept: "application/vnd.github+json", "user-agent": "stampcard-update-check" },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) latest = parseLatestRelease(await res.json());
    } catch {
      /* offline or rate limited: keep what we knew, try again next time */
    }
    cache = { at: Date.now(), latest };
  }
  const latest = cache.latest;
  return { enabled: true, current: VERSION, latest, available: !!latest && isNewerVersion(latest.version, VERSION) };
}
