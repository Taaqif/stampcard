import { logoSourcesFromHtml, logoSourcesFromManifest, pickLogoSources, type LogoSource } from "@stampcard/shared";
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { trimLogo } from "./logo-trim";

/**
 * Find a merchant's logo by reading its own website, from the phone itself (no Stamp Card server or
 * third-party favicon service needed): same sources and ranking as the server's lookup
 * (apps/server/src/lib/logo-lookup.ts). Every candidate is re-encoded as a PNG of at most 256px, so it
 * shows everywhere (ICO included) and the server accepts it when the card syncs.
 */

export type LogoCandidate = { uri: string; width: number; height: number; kind: LogoSource["kind"]; source: string };
export type LogoLookup = { themeColor: string | null; candidates: LogoCandidate[] };

const MAX_HTML = 5 * 1024 * 1024;
const MAX_IMAGE = 1024 * 1024;
const OUT = 256;

async function get(url: string, timeoutMs: number, accept: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // Ask for uncompressed bodies: Android's HTTP stack fails with "Brotli stream decoding failed" on some
    // sites' compressed responses. These pages and icons are small, so compression buys little.
    return await fetch(url, { signal: ctrl.signal, headers: { accept, "accept-encoding": "identity" } });
  } finally {
    clearTimeout(timer);
  }
}

function sniff(b: Uint8Array): "png" | "jpg" | "gif" | "webp" | "ico" | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "webp";
  if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && b[3] === 0x00) return "ico";
  return null;
}

/** Cheap content hash (FNV-1a) to drop the same image served under two URLs. */
function hash(b: Uint8Array) {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return `${b.length}:${h >>> 0}`;
}

const workDir = () => {
  const d = new Directory(Paths.cache, "logo-lookup");
  if (d.exists) d.delete();
  d.create({ intermediates: true });
  return d;
};

type Got = LogoCandidate & { quality: number; hint: number; key: string };

async function fetchCandidate(c: LogoSource, dir: Directory, i: number): Promise<Got | null> {
  try {
    const res = await get(c.url, 6000, "image/*");
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const ext = sniff(bytes);
    if (!ext || bytes.length < 100 || bytes.length > MAX_IMAGE) return null;
    const raw = new File(dir, `raw-${i}.${ext}`);
    raw.write(bytes);
    const img = await ImageManipulator.manipulate(raw.uri).renderAsync();
    const { width, height } = img;
    if (width < 16 || height < 16) return null;
    const scale = Math.min(1, OUT / Math.max(width, height));
    const out = await (scale < 1
      ? ImageManipulator.manipulate(raw.uri)
          .resize({ width: Math.round(width * scale), height: Math.round(height * scale) })
          .renderAsync()
      : Promise.resolve(img)
    ).then((r) => r.saveAsync({ format: SaveFormat.PNG }));
    const uri = await trimLogo(out.uri);
    const short = Math.min(width, height);
    let quality = Math.min(short, 512);
    if (Math.max(width, height) / short > 1.25) quality *= 0.25;
    if (c.maskable) quality *= 0.85;
    if (ext === "ico") quality *= 0.9;
    return { uri, width, height, kind: c.kind, source: res.url || c.url, quality, hint: c.score, key: hash(bytes) };
  } catch {
    return null;
  }
}

export async function lookupLogos(website: string): Promise<LogoLookup> {
  const url = /^https?:\/\//i.test(website.trim()) ? website.trim() : `https://${website.trim()}`;
  let page: Response;
  try {
    page = await get(url, 10_000, "text/html,*/*;q=0.5");
  } catch {
    throw new Error("Couldn't reach that website. Check the address and your connection.");
  }
  if (page.status >= 400) throw new Error(`The website returned an error (${page.status}).`);
  let html: string;
  try {
    html = (await page.text()).slice(0, MAX_HTML);
  } catch {
    throw new Error("Couldn't read that website's page. Try again, or pick a logo from your photos.");
  }
  const base = page.url || url;

  const found = logoSourcesFromHtml(html, base);
  const sources = found.sources;
  let themeColor = found.themeColor;
  if (found.manifestUrl) {
    try {
      const m = await get(found.manifestUrl, 5000, "application/manifest+json,application/json,*/*");
      const fromManifest = logoSourcesFromManifest(await m.text(), m.url || found.manifestUrl);
      themeColor ??= fromManifest.themeColor;
      sources.push(...fromManifest.sources);
    } catch {
      /* manifest optional */
    }
  }

  const dir = workDir();
  const got = (await Promise.all(pickLogoSources(sources).map((c, i) => fetchCandidate(c, dir, i)))).filter((g): g is Got => g !== null);
  const unique = new Map<string, Got>();
  for (const g of got) if (!unique.has(g.key)) unique.set(g.key, g);

  // Real icons of usable size first (og:image is usually a banner), then by actual quality.
  const usable = (g: Got) => g.kind === "icon" && Math.min(g.width, g.height) >= 32;
  const sorted = [...unique.values()].sort((a, b) => Number(usable(b)) - Number(usable(a)) || b.quality - a.quality || b.hint - a.hint);
  if (!sorted.length) throw new Error("No logo found on that website.");
  return {
    themeColor,
    candidates: sorted.slice(0, 8).map(({ uri, width, height, kind, source }) => ({ uri, width, height, kind, source })),
  };
}

/** Shrink a picked photo the same way (max 256px PNG, see-through margins trimmed), so logos stay small in the DB and on the server. */
export async function shrinkLogo(uri: string): Promise<string> {
  try {
    const img = await ImageManipulator.manipulate(uri).renderAsync();
    const scale = Math.min(1, OUT / Math.max(img.width, img.height));
    const ctx = ImageManipulator.manipulate(uri);
    if (scale < 1) ctx.resize({ width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
    return await trimLogo((await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.PNG })).uri);
  } catch {
    return uri;
  }
}

/** Download an image from a direct link and store it as a small PNG (same treatment as a picked photo). */
export async function logoFromUrl(raw: string): Promise<string> {
  const url = /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  let res: Response;
  try {
    res = await get(url, 10_000, "image/*,*/*;q=0.5");
  } catch {
    throw new Error("Couldn't reach that link. Check the address and your connection.");
  }
  if (!res.ok) throw new Error(`The link returned an error (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ext = sniff(bytes);
  if (!ext || bytes.length < 100) throw new Error("That link isn't a PNG, JPG, GIF, WebP or ICO image.");
  if (bytes.length > 5 * MAX_IMAGE) throw new Error("That image is too large (over 5 MB).");
  const dir = workDir();
  const file = new File(dir, `url.${ext}`);
  file.write(bytes);
  const out = await shrinkLogo(file.uri);
  if (out === file.uri) throw new Error("Couldn't read that image.");
  return out;
}
