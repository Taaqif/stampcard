/** Where releases are published. The update checks (server for admins, the mobile app) read this repository. */
export const RELEASES_REPO = "Taaqif/stampcard";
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
