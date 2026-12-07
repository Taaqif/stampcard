/** Web stand-in for apps/mobile/src/widgets/data.ts in /widget-lab: sample cards carry their logo as a data URI. */
import { stampPaths } from "@stampcard/shared";

export function logoDataUri(card: { logoUri: string | null }) {
  return card.logoUri;
}

const STAMP = stampPaths();
export function stampSvg(color: string, star = "#F27655") {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 72 72"><g transform="rotate(${STAMP.tilt} 32 32)"><path d="${STAMP.outer}${STAMP.window}" fill="${color}" fill-rule="evenodd"/><polygon points="${STAMP.star}" fill="${star}" stroke="${star}" stroke-width="${STAMP.starRound}" stroke-linejoin="round"/></g></svg>`;
}
