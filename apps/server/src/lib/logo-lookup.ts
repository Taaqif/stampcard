import { createHash } from "node:crypto";
import { BOT_CHALLENGE_MESSAGE, isBotChallenge, logoSourcesFromHtml, logoSourcesFromManifest, pickLogoSources, type LogoLookupResult, type LogoSource } from "@stampcard/shared";
import { sniffImage } from "./image";
import { extractLargestPngFromIco, imageSize } from "./image-size";
import { safeFetch, SafeFetchError, validateUrl } from "./safe-fetch";

/**
 * Find a merchant's logo by reading its own website (no third-party favicon services).
 * Candidates come from <link rel=icon|apple-touch-icon>, the web manifest, well-known paths and og:image.
 * The best-guess candidates are fetched in parallel and ranked by their *actual* pixel size, so a
 * 512px manifest icon beats a 32px favicon even when the HTML lists them the other way round.
 */

type Candidate = LogoSource;

const MAX_HTML = 5 * 1024 * 1024;
const MAX_IMAGE = 1024 * 1024;

export function normalizeWebsite(input: string): URL {
  const trimmed = input.trim();
  return validateUrl(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
}

type Fetched = {
  url: string;
  data: Buffer;
  mime: string;
  width: number;
  height: number;
  quality: number;
  hint: number;
  kind: Candidate["kind"];
};

/**
 * Quality = usable logo resolution. Square-ish images score by their short side (capped at 512, more
 * isn't visible); wide banners like og:image are heavily penalised; maskable icons lose a little for padding.
 */
async function fetchCandidate(c: Candidate): Promise<Fetched | null> {
  try {
    const img = await safeFetch(c.url, { maxBytes: MAX_IMAGE, timeoutMs: 5000, accept: "image/*" });
    if (img.status !== 200) return null;
    let data = img.body;
    let mime = sniffImage(data);
    if (!mime || data.length < 100) return null;
    if (mime === "image/x-icon") {
      const png = extractLargestPngFromIco(data);
      if (png) {
        data = png;
        mime = "image/png";
      }
    }
    const size = imageSize(data, mime);
    if (!size || size.width < 16 || size.height < 16) return null;
    const short = Math.min(size.width, size.height);
    const aspect = Math.max(size.width, size.height) / short;
    let quality = Math.min(short, 512);
    if (aspect > 1.25) quality *= 0.25;
    if (c.maskable) quality *= 0.85;
    if (mime === "image/x-icon") quality *= 0.9;
    return { url: img.url.href, data, mime, ...size, quality, hint: c.score, kind: c.kind };
  } catch {
    return null;
  }
}

export async function lookupLogos(website: string): Promise<LogoLookupResult> {
  // Big pages (flybuys.com.au) are read as far as MAX_HTML (5 MB): the icons and manifest are listed in the <head>.
  const page = await safeFetch(normalizeWebsite(website), { maxBytes: MAX_HTML, accept: "text/html,*/*;q=0.5", truncate: true });
  if (page.status >= 400) throw new SafeFetchError(`The website returned an error (${page.status})`);
  const base = page.url;
  const html = page.body.toString("utf8");
  if (isBotChallenge(page.status, html)) throw new SafeFetchError(BOT_CHALLENGE_MESSAGE);
  const found = logoSourcesFromHtml(html, base.href);
  const candidates = found.sources;
  let themeColor = found.themeColor;
  if (found.manifestUrl) {
    try {
      const m = await safeFetch(found.manifestUrl, { maxBytes: 256 * 1024, timeoutMs: 4000 });
      const fromManifest = logoSourcesFromManifest(m.body.toString("utf8"), m.url.href);
      themeColor ??= fromManifest.themeColor;
      candidates.push(...fromManifest.sources);
    } catch {
      /* manifest optional */
    }
  }

  const picks = pickLogoSources(candidates);
  const fetched = (await Promise.all(picks.map((c) => fetchCandidate(c)))).filter((f): f is Fetched => f !== null);

  // Same bytes under different URLs (favicon.ico vs favicon-x.ico) → keep one.
  const unique = new Map<string, Fetched>();
  for (const f of fetched) {
    const key = createHash("sha256").update(f.data).digest("hex");
    if (!unique.has(key)) unique.set(key, f);
  }

  // Recommendation order: real icons of usable size first (og:image is usually a banner with
  // taglines and padding, e.g. redrooster.com.au), then by actual quality.
  const usableIcon = (f: Fetched) => f.kind === "icon" && Math.min(f.width, f.height) >= 32;
  const sorted = [...unique.values()].sort(
    (a, b) => Number(usableIcon(b)) - Number(usableIcon(a)) || b.quality - a.quality || b.hint - a.hint,
  );
  if (!sorted.length) throw new SafeFetchError("No logo found on that website");

  // Keep the JSON response reasonable: at most 8 images, ~3 MB in total.
  let budget = 3 * 1024 * 1024;
  const results: LogoLookupResult["candidates"] = [];
  for (const f of sorted.slice(0, 8)) {
    if (f.data.length > budget && results.length) continue;
    budget -= f.data.length;
    results.push({
      dataUrl: `data:${f.mime};base64,${f.data.toString("base64")}`,
      mime: f.mime,
      width: f.width,
      height: f.height,
      kind: f.kind,
      source: f.url,
    });
  }
  return { themeColor, candidates: results };
}

/** One image from a direct link, as a data URL (the caller re-encodes it, so ICO is unpacked to PNG here). */
export async function fetchLogoFromUrl(raw: string): Promise<LogoLookupResult["candidates"][number]> {
  const img = await safeFetch(normalizeWebsite(raw), { maxBytes: MAX_IMAGE * 5, timeoutMs: 8000, accept: "image/*" });
  if (img.status !== 200) throw new SafeFetchError(`The link returned an error (${img.status})`);
  let data = img.body;
  let mime = sniffImage(data);
  if (!mime || data.length < 100) throw new SafeFetchError("That link isn't a PNG, JPG, GIF, WebP or ICO image");
  if (mime === "image/x-icon") {
    const png = extractLargestPngFromIco(data);
    if (png) {
      data = png;
      mime = "image/png";
    }
  }
  const size = imageSize(data, mime);
  if (!size) throw new SafeFetchError("Couldn't read that image");
  return { dataUrl: `data:${mime};base64,${data.toString("base64")}`, mime, width: size.width, height: size.height, kind: "icon", source: img.url.href };
}
