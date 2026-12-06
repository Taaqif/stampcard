# Stamp Card brand assets

A tilted postage stamp (perforated frame) with a rounded star.

| Colour   | Hex       |
| -------- | --------- |
| Charcoal | `#0F1115` |
| Coral    | `#F27655` |
| Light    | `#F5F5F5` |

## Files

`svg/` is the source of truth. `png/` has every mark and icon at 64, 128, 256, 512 and 1024 px, and the wordmarks
at 1×, @2x and @4x (411×96 at 1×).

| Name                     | Use                                                                         |
| ------------------------ | --------------------------------------------------------------------------- |
| `mark-on-dark`           | Mark for dark backgrounds: white stamp, coral star                          |
| `mark-on-light`          | Mark for light backgrounds: charcoal stamp, coral star                      |
| `mark-mono-white`        | Single colour, for dark backgrounds                                         |
| `mark-mono-charcoal`     | Single colour, for light backgrounds                                        |
| `icon-charcoal`          | App icon (primary): charcoal tile, rounded corners, transparent outside     |
| `icon-coral`             | App icon (alternate): coral tile, all-white stamp                           |
| `icon-light`             | App icon on light: light tile, charcoal stamp                               |
| `icon-charcoal-full`     | Square, full-bleed (store listings, Apple touch icon; the OS rounds it)      |
| `icon-charcoal-maskable` | Square, full-bleed, mark inside Android's 80% safe zone (adaptive icons)    |
| `wordmark-on-dark`       | Mark + "Stamp Card" for dark backgrounds                                    |
| `wordmark-on-light`      | Mark + "Stamp Card" for light backgrounds                                   |
| `wordmark-mono-*`        | Single-colour wordmarks                                                     |

The wordmark SVGs embed the Geist font (weight 800), so they render the same in any browser. Some design tools
ignore embedded web fonts; use the PNGs there.

## Regenerating

Marks and icons come from `apps/web/scripts/brand.mjs` (`VARIANTS`); `node apps/web/scripts/brand.mjs` refreshes the
app's copies in `apps/web/public/brand/`. The PNGs here and the wordmark SVGs (whose width is measured from the real
font) were rendered from those SVGs with a headless browser.
