import * as Clipboard from "expo-clipboard";
import { BOT_CHALLENGE_MESSAGE, isBotChallenge, logoSourcesFromHtml, logoSourcesFromManifest, pickLogoSources, type LogoSource } from "@stampcard/shared";
import { Directory, File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { api, ApiError } from "./api";
import { trimLogo } from "./logo-trim";
import { getSettings } from "./settings";

/**
 * Find a merchant's logo by reading its own website. Connected to a server, the server looks, so phone and web find
 * the same. Otherwise (or when the server can't be reached) the phone looks itself, with no third-party favicon
 * service: same sources and ranking as the server's lookup (apps/server/src/lib/logo-lookup.ts). Every candidate is re-encoded as a PNG of at most 640×384px, so it
 * shows everywhere (ICO and SVG included) and the server accepts it when the card syncs.
 */

export type LogoCandidate = { uri: string; width: number; height: number; kind: LogoSource["kind"]; source: string };
export type LogoLookup = { themeColor: string | null; candidates: LogoCandidate[] };
/** The server's answer (POST /api/logos/lookup): images as data URLs. */
type ServerLookup = {
  themeColor: string | null;
  candidates: { dataUrl: string; width: number; height: number; kind: LogoSource["kind"]; source: string }[];
};

const MAX_HTML = 5 * 1024 * 1024;
/**
 * Same as the server's lookup. Without one, Android sends "okhttp/…", which some sites answer with an empty page
 * (flybuys.com.au) though they serve this the real one.
 */
const USER_AGENT = "Mozilla/5.0 (compatible; StampCard/1.0; +self-hosted logo lookup)";
const MAX_IMAGE = 1024 * 1024;
/**
 * Stored logo size: at most LONG px on the long side and SHORT on the short one. A wide wordmark keeps real detail
 * (640×213 for 3:1, where a plain 256px cap left 256×85 to be stretched across the card), square ones are 384px:
 * sharp at the sizes they're drawn (64pt card header at 3×), still small in the DB and the widgets.
 */
const LONG = 640;
const SHORT = 384;

async function get(url: string, timeoutMs: number, accept: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // Ask for uncompressed bodies: Android's HTTP stack fails with "Brotli stream decoding failed" on some
    // sites' compressed responses. These pages and icons are small, so compression buys little.
    return await fetch(url, { signal: ctrl.signal, headers: { accept, "accept-encoding": "identity", "user-agent": USER_AGENT } });
  } finally {
    clearTimeout(timer);
  }
}

export function sniff(b: Uint8Array): "png" | "jpg" | "gif" | "webp" | "ico" | "svg" | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "webp";
  if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && b[3] === 0x00) return "ico";
  // SVG: text with an <svg> element near the start (after any XML prolog, comments or doctype).
  const head = new TextDecoder().decode(b.subarray(0, 1024)).trimStart().toLowerCase();
  if ((head.startsWith("<") && head.includes("<svg")) || head.startsWith("<svg")) return "svg";
  return null;
}

/** Decode cap: room to trim margins before the final fit, small enough not to run a phone out of memory. */
const DECODE_MAX = 900;

/**
 * Any image file → a PNG, decoded at no more than DECODE_MAX px. Decoded by expo-image first (the same decoders the
 * app draws with: WebP, animated WebP/GIF's first frame, SVG, large PNGs downsampled as they load), falling back to
 * the image manipulator's own loader. Returns the PNG's uri and the decoded size, or null if neither can read it.
 */
export async function toPng(uri: string): Promise<{ uri: string; width: number; height: number } | null> {
  const attempts: (() => Promise<Parameters<typeof ImageManipulator.manipulate>[0]>)[] = [
    () => Image.loadAsync(uri, { maxWidth: DECODE_MAX, maxHeight: DECODE_MAX }),
    async () => uri,
  ];
  for (const load of attempts) {
    try {
      const src = await load();
      const opts = typeof src === "string" ? { maxWidth: DECODE_MAX, maxHeight: DECODE_MAX } : undefined;
      const img = await ImageManipulator.manipulate(src, opts).renderAsync();
      const { width, height } = img;
      if (!width || !height) continue;
      return { uri: (await img.saveAsync({ format: SaveFormat.PNG })).uri, width, height };
    } catch {
      /* try the next decoder */
    }
  }
  return null;
}

/** Shrink a PNG to the stored logo size (never enlarged). */
async function fit(uri: string): Promise<string> {
  try {
    const img = await ImageManipulator.manipulate(uri).renderAsync();
    const { width: w, height: h } = img;
    const scale = Math.min(1, LONG / Math.max(w, h), SHORT / Math.min(w, h));
    if (scale >= 1) return uri;
    const out = await ImageManipulator.manipulate(uri)
      .resize({ width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) })
      .renderAsync();
    return (await out.saveAsync({ format: SaveFormat.PNG })).uri;
  } catch {
    return uri;
  }
}

/**
 * Any image → the stored logo: decoded, see-through margins trimmed at full detail, then fitted to LONG × SHORT.
 * Null if it can't be read.
 */
async function normalize(uri: string): Promise<{ uri: string; width: number; height: number } | null> {
  const png = await toPng(uri);
  if (!png) return null;
  return { uri: await fit(await trimLogo(png.uri)), width: png.width, height: png.height };
}

/** Cheap content hash (FNV-1a) to drop the same image served under two URLs. */
function hash(b: Uint8Array) {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 0x01000193);
  return `${b.length}:${h >>> 0}`;
}

/**
 * A fresh folder per lookup (the last one's is cleared). Fresh *paths* matter, not just fresh files: image
 * decoders cache by URI, so reusing "server-0.png" for a new search showed the previous search's logos.
 */
const workDir = () => {
  const root = new Directory(Paths.cache, "logo-lookup");
  if (root.exists) root.delete();
  const d = new Directory(root, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  d.create({ intermediates: true });
  return d;
};

type Got = LogoCandidate & { quality: number; hint: number; key: string };

/** Image bytes → the stored logo PNG (trimmed, fitted), and the decoded size. Null if unusable. */
async function storeImage(bytes: Uint8Array, dir: Directory, name: string): Promise<{ uri: string; width: number; height: number; ext: string } | null> {
  const ext = sniff(bytes);
  if (!ext || bytes.length < 100) return null;
  const raw = new File(dir, `${name}.${ext}`);
  raw.write(bytes);
  const png = await normalize(raw.uri);
  if (!png || png.width < 16 || png.height < 16) return null;
  return { ...png, ext };
}

async function fetchCandidate(c: LogoSource, dir: Directory, i: number): Promise<Got | null> {
  try {
    const res = await get(c.url, 6000, "image/*");
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE) return null;
    const img = await storeImage(bytes, dir, `raw-${i}`);
    if (!img) return null;
    const { uri, width, height, ext } = img;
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

// ---------- through the connected server ----------

/**
 * Connected to a server: ask it, so the phone finds exactly what the web app finds (same code, a server's
 * network rather than a phone's, no CORS or HTTP-stack quirks). Returns null when the phone should look itself:
 * no server, lookup turned off there, or the server can't be reached.
 */
async function viaServer<T>(path: string, body: unknown): Promise<T | null> {
  const server = getSettings().server;
  if (!server || server.needsReconnect) return null;
  try {
    return await api<T>(server.url, path, { method: "POST", body, timeoutMs: 30_000 });
  } catch (e) {
    // 0: unreachable; 401: signed out there; 404: lookup turned off. The server's own answer otherwise
    // (e.g. "No logo found on that website") stands.
    if (e instanceof ApiError && (e.status === 0 || e.status === 401 || e.status === 404 || e.status === 429 || e.status >= 500)) return null;
    throw e;
  }
}

const fromDataUrl = (dataUrl: string) => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (c) => c.charCodeAt(0));

async function lookupViaServer(website: string): Promise<LogoLookup | null> {
  const r = await viaServer<ServerLookup>("/logos/lookup", { website });
  if (!r) return null;
  const dir = workDir();
  const candidates: LogoCandidate[] = [];
  for (const [i, c] of r.candidates.entries()) {
    try {
      const img = await storeImage(fromDataUrl(c.dataUrl), dir, `server-${i}`);
      if (img) candidates.push({ uri: img.uri, width: c.width, height: c.height, kind: c.kind, source: c.source });
    } catch {
      /* skip this one */
    }
  }
  if (!candidates.length) throw new Error("No logo found on that website.");
  return { themeColor: r.themeColor, candidates };
}

/** Logos from a merchant's website, best first: through the connected server when there is one, else from the phone. */
export async function lookupLogos(website: string): Promise<LogoLookup> {
  return (await lookupViaServer(website)) ?? lookupOnPhone(website);
}

async function lookupOnPhone(website: string): Promise<LogoLookup> {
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
  if (isBotChallenge(page.status, html)) throw new Error(BOT_CHALLENGE_MESSAGE);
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

/** A picked photo (or any image) as a stored logo: same treatment as found ones (trimmed, fitted to LONG × SHORT PNG). */
export async function shrinkLogo(uri: string): Promise<string> {
  return (await normalize(uri))?.uri ?? uri;
}

/** A copied image (a screenshot, an image copied in another app), if the clipboard holds one. */
export async function clipboardHasImage(): Promise<boolean> {
  try {
    return await Clipboard.hasImageAsync();
  } catch {
    return false;
  }
}

/** Store the copied image as a logo (same treatment as a picked photo). */
export async function logoFromClipboard(): Promise<string> {
  const pasted = await Clipboard.getImageAsync({ format: "png" });
  if (!pasted?.data) throw new Error("There's no image on the clipboard.");
  const img = await storeImage(fromDataUrl(pasted.data), workDir(), "clipboard").catch(() => null);
  if (!img) throw new Error("Couldn't read the copied image.");
  return img.uri;
}

/** Download an image from a direct link and store it as a small PNG (same treatment as a picked photo). */
export async function logoFromUrl(raw: string): Promise<string> {
  const viaServerResult = await viaServer<ServerLookup["candidates"][number]>("/logos/fetch", { url: raw });
  if (viaServerResult) {
    const img = await storeImage(fromDataUrl(viaServerResult.dataUrl), workDir(), "url-server").catch(() => null);
    if (!img) throw new Error("Couldn't read that image.");
    return img.uri;
  }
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
  if (!ext || bytes.length < 100) throw new Error("That link isn't a PNG, JPG, GIF, WebP, SVG or ICO image.");
  if (bytes.length > 5 * MAX_IMAGE) throw new Error("That image is too large (over 5 MB).");
  const dir = workDir();
  const file = new File(dir, `url.${ext}`);
  file.write(bytes);
  const out = await shrinkLogo(file.uri);
  if (out === file.uri) throw new Error("Couldn't read that image.");
  return out;
}
