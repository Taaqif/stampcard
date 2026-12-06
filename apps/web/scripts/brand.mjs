#!/usr/bin/env node
/**
 * Stamp Card brand assets: the tilted perforated stamp with a rounded star.
 * Palette: charcoal #0F1115, coral #F27655, light #F5F5F5.
 *
 *   node apps/web/scripts/brand.mjs          → writes public/brand/*.svg and public/favicon.svg
 *
 * PNG icons (pwa-*.png, apple-touch-icon.png) are rendered from icon-charcoal*.svg; re-export them with any SVG
 * rasteriser (e.g. a headless browser screenshot) if the mark changes.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";
// Stamp mark geometry, in a 64×64 box. Tilted postage stamp: perforated frame + rounded star.
export const C = { charcoal: "#0F1115", coral: "#F27655", light: "#F5F5F5", white: "#FFFFFF" };
const r = (n) => Math.round(n * 100) / 100;

function star(cx, cy, R, ri) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? ri : R;
    pts.push(`${r(cx + rad * Math.cos(a))},${r(cy + rad * Math.sin(a))}`);
  }
  return pts.join(" ");
}

/** Stamp mark. id must be unique per document (mask id). */
export function mark({ stamp, star: starFill, id = "s", tilt = -12, size = 64, x = 0, y = 0 }) {
  const lo = 9, hi = 55, n = 6, hole = 2.3, inset = 6.6;
  const holes = [];
  for (let i = 0; i < n; i++) {
    const t = lo + ((hi - lo) * (i + 0.5)) / n;
    holes.push([t, lo], [t, hi], [lo, t], [hi, t]);
  }
  const s = size / 64;
  return `<g transform="translate(${x} ${y}) scale(${r(s)})">
  <mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
    <rect x="${lo}" y="${lo}" width="${hi - lo}" height="${hi - lo}" rx="1.2" fill="#fff"/>
    ${holes.map(([hx, hy]) => `<circle cx="${r(hx)}" cy="${r(hy)}" r="${hole}" fill="#000"/>`).join("")}
    <rect x="${lo + inset}" y="${lo + inset}" width="${hi - lo - 2 * inset}" height="${hi - lo - 2 * inset}" rx="1" fill="#000"/>
  </mask>
  <g transform="rotate(${tilt} 32 32)">
    <rect width="64" height="64" fill="${stamp}" mask="url(#${id})"/>
    <polygon points="${star(32, 32.8, 10.6, 4.9)}" fill="${starFill}" stroke="${starFill}" stroke-width="2.4" stroke-linejoin="round"/>
  </g>
</g>`;
}

export const svg = (w, h, body, extra = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"${extra}>\n${body}\n</svg>\n`;

/** App icon tile. full = square full-bleed (maskable / apple), else rounded tile with transparent corners. */
export function icon({ bg, stamp, star: starFill, full = false, pad = 0.15 }) {
  const S = 512;
  const inner = S * (1 - 2 * pad);
  const bgEl = full ? `<rect width="${S}" height="${S}" fill="${bg}"/>` : `<rect width="${S}" height="${S}" rx="${S * 0.225}" fill="${bg}"/>`;
  return svg(S, S, bgEl + mark({ stamp, star: starFill, size: inner, x: (S - inner) / 2, y: (S - inner) / 2 }));
}



/** Every logo/icon variant, by file name. Shared with the asset export. */
export const VARIANTS = {
  "mark-on-dark.svg": () => svg(64, 64, mark({ stamp: C.white, star: C.coral })),
  "mark-on-light.svg": () => svg(64, 64, mark({ stamp: C.charcoal, star: C.coral })),
  "mark-mono-white.svg": () => svg(64, 64, mark({ stamp: C.white, star: C.white })),
  "mark-mono-charcoal.svg": () => svg(64, 64, mark({ stamp: C.charcoal, star: C.charcoal })),
  "icon-charcoal.svg": () => icon({ bg: C.charcoal, stamp: C.white, star: C.coral }),
  "icon-coral.svg": () => icon({ bg: C.coral, stamp: C.white, star: C.white }),
  "icon-light.svg": () => icon({ bg: C.light, stamp: C.charcoal, star: C.coral }),
  // Full-bleed squares: maskable (content inside the 80% safe zone) and store/Apple icons.
  "icon-charcoal-maskable.svg": () => icon({ bg: C.charcoal, stamp: C.white, star: C.coral, full: true, pad: 0.22 }),
  "icon-charcoal-full.svg": () => icon({ bg: C.charcoal, stamp: C.white, star: C.coral, full: true, pad: 0.15 }),
};

// Run directly: write the app's copies (public/brand + favicon).
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] ?? fileURLToPath(new URL("../public/brand", import.meta.url));
  fs.mkdirSync(out, { recursive: true });
  for (const [file, make] of Object.entries(VARIANTS)) fs.writeFileSync(`${out}/${file}`, make());
  // Favicon follows the browser theme (charcoal stamp on light tabs, white on dark).
  fs.writeFileSync(
    `${out}/../favicon.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<style>.st{fill:${C.charcoal}}@media (prefers-color-scheme: dark){.st{fill:${C.white}}}</style>
${mark({ stamp: "currentColor", star: C.coral }).replace('fill="currentColor"', 'class="st"')}
</svg>
`,
  );
}
