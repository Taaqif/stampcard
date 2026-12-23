/**
 * The server/app contract level. Bumped only when an app needs a newer server to work fully (a new card column,
 * a new endpoint), not on every release: a patch-level difference between app and server is fine.
 * 1: everything up to v1.2.21. 2: card logo shapes (v1.2.22). 3: custom card order in preferences (v1.2.27).
 * 4: archived cards (v1.2.28). 5: logo colours and text colour on cards (v1.2.41).
 * (Sharing, v1.3.1, needs no bump: older apps keep working with it, and newer ones check the "sharing" capability.)
 */
export const API_LEVEL = 5;

export type Compatibility =
  | { ok: true }
  /** The server is behind what this app needs (some things won't sync or save). */
  | { ok: false; update: "server"; serverLevel: number }
  /** The server is ahead of this app: update the app. */
  | { ok: false; update: "app"; serverLevel: number };

/** Compare a server's API level (missing on servers older than the check: level 1) with this client's. */
export function compatibility(serverLevel: number | null | undefined): Compatibility {
  const level = serverLevel ?? 1;
  if (level < API_LEVEL) return { ok: false, update: "server", serverLevel: level };
  if (level > API_LEVEL) return { ok: false, update: "app", serverLevel: level };
  return { ok: true };
}

/** Where releases are published. The update checks (server for admins, the mobile app) read this repository. */
export const RELEASES_REPO = "Taaqif/stampcard";
/** The project on GitHub (opened from the version number in the apps). */
export const REPO_URL = `https://github.com/${RELEASES_REPO}`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;

export type LatestRelease = {
  /** 1.2.3 (the tag without its "v"). */
  version: string;
  /** The release page. */
  url: string;
  /** Direct downloads attached to the release, when present. */
  apkUrl: string | null;
  ipaUrl: string | null;
};

const parts = (v: string): [number, number, number] | null => {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

/** True for a plain release version such as 1.2.3 (not "main" or a pre-release). */
export const isReleaseVersion = (v: string) => parts(v) !== null;

/** Is `latest` a higher release than `current`? Anything that isn't a plain x.y.z is never "newer". */
export function isNewerVersion(latest: string, current: string): boolean {
  const a = parts(latest);
  const b = parts(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i]! !== b[i]!) return a[i]! > b[i]!;
  return false;
}

const DOWNLOADS = `https://github.com/${RELEASES_REPO}/releases/download/`;

/** The few fields we use from GitHub's "latest release" response; null for anything else (drafts, other tags). */
export function parseLatestRelease(json: unknown): LatestRelease | null {
  if (!json || typeof json !== "object") return null;
  const r = json as { tag_name?: unknown; html_url?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown };
  if (typeof r.tag_name !== "string" || !parts(r.tag_name) || r.draft === true || r.prerelease === true) return null;
  const version = r.tag_name.replace(/^v/, "");
  const url = typeof r.html_url === "string" && r.html_url.startsWith(`https://github.com/${RELEASES_REPO}/`) ? r.html_url : `https://github.com/${RELEASES_REPO}/releases/tag/${r.tag_name}`;
  const assets = Array.isArray(r.assets) ? (r.assets as { name?: unknown; browser_download_url?: unknown }[]) : [];
  const find = (ext: string) => {
    const a = assets.find((x) => typeof x.name === "string" && x.name.endsWith(ext) && typeof x.browser_download_url === "string" && x.browser_download_url.startsWith(DOWNLOADS));
    return (a?.browser_download_url as string | undefined) ?? null;
  };
  return { version, url, apkUrl: find(".apk"), ipaUrl: find(".ipa") };
}

/**
 * What a server can do, beyond the basics. The server lists its own in /api/server-info; an app turns off the
 * features whose capability its server lacks (they wouldn't sync), and keeps them when it has no server at all.
 */
export const CAPABILITIES = ["logoShape", "cardOrder", "archive", "cardColors", "sharing", "categories"] as const;
export type Capability = (typeof CAPABILITIES)[number];

/**
 * Servers from before the list (v1.2.26 and older) report none: assume what every one of them that an app could
 * meet already did, or harmlessly ignores (a logo shape it doesn't know is just not saved).
 */
const ASSUMED: readonly Capability[] = ["logoShape"];

/** Whether a server (its `capabilities` from server-info; undefined = an older server) supports something. */
export const serverCan = (capabilities: readonly string[] | null | undefined, c: Capability) =>
  (capabilities ?? ASSUMED).includes(c);
