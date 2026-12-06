import { createHash } from "node:crypto";
import type { LogoLookupResult } from "@stampcard/shared";
import { sniffImage } from "./image";
import { extractLargestPngFromIco, imageSize } from "./image-size";
import { safeFetch, SafeFetchError, validateUrl } from "./safe-fetch";

/**
 * Find a merchant's logo by reading its own website (no third-party favicon services).
 * Candidates come from <link rel=icon|apple-touch-icon>, the web manifest, well-known paths and og:image.
 * The best-guess candidates are fetched in parallel and ranked by their *actual* pixel size, so a
 * 512px manifest icon beats a 32px favicon even when the HTML lists them the other way round.
 */

/** "icon": the site's own icons (link rel=icon, apple-touch-icon, manifest, well-known paths).
 *  "social": og:image / twitter:image — share cards with taglines and padding, used only as a last resort. */
type Candidate = { url: string; score: number; kind: "icon" | "social"; maskable?: boolean };

const MAX_HTML = 1024 * 1024;
const MAX_IMAGE = 1024 * 1024;

export function normalizeWebsite(input: string): URL {
  const trimmed = input.trim();
  return validateUrl(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
}

function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    attrs[m[1]!.toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return attrs;
}

const decodeEntities = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

function largestSize(sizes: string | undefined): number {
  if (!sizes) return 0;
  if (sizes.toLowerCase() === "any") return 512;
  return Math.max(0, ...sizes.split(/\s+/).map((s) => Number.parseInt(s.split(/x/i)[0] ?? "0", 10) || 0));
}

const isSvg = (url: string, type?: string) => /\.svg(\?|#|$)/i.test(url) || type === "image/svg+xml";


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
  const page = await safeFetch(normalizeWebsite(website), { maxBytes: MAX_HTML, accept: "text/html,*/*;q=0.5" });
  if (page.status >= 400) throw new SafeFetchError(`The website returned an error (${page.status})`);
  const base = page.url;
  const html = page.body.toString("utf8");
  const head = html.slice(0, html.search(/<\/head>/i) > 0 ? html.search(/<\/head>/i) : 200_000);

  const candidates: Candidate[] = [];
  let themeColor: string | null = null;
  let manifestUrl: string | null = null;
  const abs = (href: string) => {
    try {
      return new URL(href, base).href;
    } catch {
      return null;
    }
  };

  for (const [tag] of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = parseAttrs(tag);
    const rel = (a.rel ?? "").toLowerCase().split(/\s+/);
    const href = a.href && abs(a.href);
    if (!href) continue;
    if (rel.includes("manifest")) manifestUrl = href;
    if (isSvg(href, a.type) || rel.includes("mask-icon")) continue; // SVG logos aren't stored (script risk)
    const size = largestSize(a.sizes);
    if (rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed")) {
      candidates.push({ url: href, score: 1000 + (size || 180), kind: "icon" });
    } else if (rel.includes("icon")) {
      candidates.push({ url: href, score: size >= 96 ? 800 + size : 300 + size, kind: "icon" });
    }
  }
  for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = parseAttrs(tag);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    if ((key === "og:image" || key === "twitter:image") && a.content) {
      const href = abs(a.content);
      if (href && !isSvg(href)) candidates.push({ url: href, score: 50, kind: "social" });
    }
    if (key === "theme-color" && a.content && !a.media?.includes("dark")) themeColor ??= toHex(a.content);
  }

  if (manifestUrl) {
    try {
      const m = await safeFetch(manifestUrl, { maxBytes: 256 * 1024, timeoutMs: 4000 });
      const manifest = JSON.parse(m.body.toString("utf8")) as {
        icons?: { src?: string; sizes?: string; type?: string; purpose?: string }[];
        theme_color?: string;
      };
      themeColor ??= manifest.theme_color ? toHex(manifest.theme_color) : null;
      for (const icon of manifest.icons ?? []) {
        if (!icon.src || isSvg(icon.src, icon.type)) continue;
        const href = new URL(icon.src, m.url).href;
        const size = largestSize(icon.sizes);
        // "maskable" icons have heavy padding; prefer "any".
        const maskable = !!icon.purpose?.includes("maskable") && !icon.purpose.includes("any");
        candidates.push({ url: href, score: (maskable ? 600 : 900) + Math.min(size, 512), kind: "icon", maskable });
      }
    } catch {
      /* manifest optional */
    }
  }

  const origin = base.origin;
  candidates.push(
    { url: `${origin}/apple-touch-icon.png`, score: 700, kind: "icon" },
    { url: `${origin}/favicon.ico`, score: 100, kind: "icon" },
  );

  const seen = new Set<string>();
  const ordered = candidates.sort((a, b) => b.score - a.score).filter((c) => !seen.has(c.url) && seen.add(c.url));

  const picks = [...ordered.filter((c) => c.kind === "icon").slice(0, 8), ...ordered.filter((c) => c.kind === "social").slice(0, 2)];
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

function toHex(color: string): string | null {
  const c = color.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c);
  if (rgb) return `#${[rgb[1], rgb[2], rgb[3]].map((v) => Math.min(255, Number(v)).toString(16).padStart(2, "0")).join("")}`;
  return null;
}
