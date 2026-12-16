/**
 * Where a merchant's website keeps its logo: <link rel=icon|apple-touch-icon>, the web manifest, well-known
 * paths and og:image. Pure string parsing, shared by the server's lookup and the mobile app (which reads the
 * site itself, so it works without a server). No third-party favicon services.
 *
 * URLs are resolved here rather than with `new URL(href, base)`: React Native's URL only concatenates.
 */

/** "icon": the site's own icons. "social": og:image / twitter:image — banners, used only as a last resort. */
export type LogoSource = { url: string; score: number; kind: "icon" | "social"; maskable?: boolean };

export function parseAttrs(tag: string): Record<string, string> {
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

/** "https://shop.example/a/b?x" → "https://shop.example" */
export function urlOrigin(url: string): string | null {
  return /^(https?:\/\/[^/?#]+)/i.exec(url)?.[1] ?? null;
}

/** Resolve `href` against the page/manifest URL `base` (absolute, protocol-relative, root- and path-relative). */
export function resolveUrl(href: string, base: string): string | null {
  const h = href.trim();
  if (!h || /^(data|javascript|blob):/i.test(h)) return null;
  if (/^https?:\/\//i.test(h)) return h;
  const origin = urlOrigin(base);
  if (!origin) return null;
  if (h.startsWith("//")) return `${origin.split(":")[0]}:${h}`;
  if (h.startsWith("/")) return origin + h;
  if (h.startsWith("?") || h.startsWith("#")) return base.replace(/[?#].*$/, "") + h;
  // Path-relative: drop the base's last segment, then walk ./ and ../
  const path = base.slice(origin.length).replace(/[?#].*$/, "");
  const parts = path.slice(0, path.lastIndexOf("/") + 1).split("/").filter(Boolean);
  for (const seg of h.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return `${origin}/${parts.join("/")}`;
}

export function toHexColor(color: string): string | null {
  const c = color.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(c);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  const rgb = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c);
  if (rgb) return `#${[rgb[1], rgb[2], rgb[3]].map((v) => Math.min(255, Number(v)).toString(16).padStart(2, "0")).join("")}`;
  return null;
}

/** Icons, share images, theme colour and manifest link from a page's <head>. `base` = the page's final URL. */
export function logoSourcesFromHtml(html: string, base: string): { sources: LogoSource[]; manifestUrl: string | null; themeColor: string | null } {
  const end = html.search(/<\/head>/i);
  const head = html.slice(0, end > 0 ? end : 200_000);
  const sources: LogoSource[] = [];
  let themeColor: string | null = null;
  let manifestUrl: string | null = null;

  for (const [tag] of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = parseAttrs(tag);
    const rel = (a.rel ?? "").toLowerCase().split(/\s+/);
    const href = a.href && resolveUrl(a.href, base);
    if (!href) continue;
    if (rel.includes("manifest")) manifestUrl = href;
    if (isSvg(href, a.type) || rel.includes("mask-icon")) continue; // SVG logos aren't stored (script risk)
    const size = largestSize(a.sizes);
    if (rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed")) {
      sources.push({ url: href, score: 1000 + (size || 180), kind: "icon" });
    } else if (rel.includes("icon")) {
      sources.push({ url: href, score: size >= 96 ? 800 + size : 300 + size, kind: "icon" });
    }
  }
  for (const [tag] of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = parseAttrs(tag);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    if ((key === "og:image" || key === "twitter:image") && a.content) {
      const href = resolveUrl(a.content, base);
      if (href && !isSvg(href)) sources.push({ url: href, score: 50, kind: "social" });
    }
    if (key === "theme-color" && a.content && !a.media?.includes("dark")) themeColor ??= toHexColor(a.content);
  }

  const origin = urlOrigin(base);
  if (origin) {
    sources.push({ url: `${origin}/apple-touch-icon.png`, score: 700, kind: "icon" }, { url: `${origin}/favicon.ico`, score: 100, kind: "icon" });
  }
  return { sources, manifestUrl, themeColor };
}

/** Icons from a web manifest (JSON text). "maskable"-only icons are padded, so they rank lower. */
export function logoSourcesFromManifest(json: string, manifestUrl: string): { sources: LogoSource[]; themeColor: string | null } {
  const manifest = JSON.parse(json) as { icons?: { src?: string; sizes?: string; type?: string; purpose?: string }[]; theme_color?: string };
  const sources: LogoSource[] = [];
  for (const icon of manifest.icons ?? []) {
    if (!icon.src || isSvg(icon.src, icon.type)) continue;
    const href = resolveUrl(icon.src, manifestUrl);
    if (!href) continue;
    const size = largestSize(icon.sizes);
    const maskable = !!icon.purpose?.includes("maskable") && !icon.purpose.includes("any");
    sources.push({ url: href, score: (maskable ? 600 : 900) + Math.min(size, 512), kind: "icon", maskable });
  }
  return { sources, themeColor: manifest.theme_color ? toHexColor(manifest.theme_color) : null };
}

/** Best guesses first, duplicates dropped; at most `icons` icons plus `social` share images. */
export function pickLogoSources(sources: LogoSource[], icons = 8, social = 2): LogoSource[] {
  const seen = new Set<string>();
  const ordered = [...sources].sort((a, b) => b.score - a.score).filter((c) => !seen.has(c.url) && seen.add(c.url));
  return [...ordered.filter((c) => c.kind === "icon").slice(0, icons), ...ordered.filter((c) => c.kind === "social").slice(0, social)];
}

/**
 * A bot-protection check (AWS WAF, Cloudflare, Imperva, Akamai…) instead of the real page: a script that only a
 * browser runs. Nothing to read in it, and no logo can be found that way, from the phone or the server.
 */
export function isBotChallenge(status: number, html: string): boolean {
  const head = html.slice(0, 50_000);
  if (html.length > 200_000) return false; // a real page
  // AWS WAF answers 202 with an empty or tiny challenge page.
  if (status === 202 && html.length < 50_000) return true;
  return /awsWafCookieDomainList|gokuProps|challenges\.cloudflare\.com|cf-chl-|_Incapsula_Resource|Just a moment\.\.\./i.test(head);
}

export const BOT_CHALLENGE_MESSAGE =
  "This website blocks automated lookups, so its logo can't be found. Paste a link to the logo image, or pick a picture instead.";
