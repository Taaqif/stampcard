import { BARCODE_LABELS } from "./barcode";
import type { Card } from "./schemas";
import { expiryStatus, formatDay } from "./expiry";

/**
 * Everything a card can be found by. Secret detail values (PINs…) are deliberately excluded so a
 * search can't be used to probe them.
 */
function haystack(card: Card): string {
  const expiry = expiryStatus(card.expiresOn);
  return [
    card.name,
    card.number,
    card.number.replace(/\s|-/g, ""),
    card.notes,
    card.website,
    card.isOwner ? "" : `shared ${card.ownerName}`,
    card.barcodeFormat ? BARCODE_LABELS[card.barcodeFormat] : "",
    // Values also without separators, so "1250" finds "1,250". Secret values are skipped entirely.
    ...card.fields.flatMap((f) => (f.secret ? [f.label] : [f.label, f.value, f.value.replace(/[\s,.-]/g, "")])),
    card.expiresOn ? `expires ${formatDay(card.expiresOn)}` : "",
    expiry?.state === "expired" ? "expired" : "",
    expiry?.state === "soon" ? "expiring soon" : "",
    card.favorite ? "favourite favorite" : "",
  ]
    .join("\n")
    .toLowerCase();
}

/** Every word in the query must appear somewhere on the card. */
export function matchesQuery(card: Card, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = haystack(card);
  return words.every((w) => hay.includes(w) || hay.includes(w.replace(/\s|-/g, "")));
}

export type QuickFilter = "expiring" | "expired" | "shared";

export function matchesFilter(card: Card, filter: QuickFilter | null): boolean {
  if (filter === "expiring") return expiryStatus(card.expiresOn)?.state === "soon";
  if (filter === "expired") return expiryStatus(card.expiresOn)?.state === "expired";
  if (filter === "shared") return !card.isOwner || card.sharedWithHousehold;
  return true;
}
