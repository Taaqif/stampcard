import { type WalletSort, byCustomOrder, cardSections } from "@stampcard/shared";
import type { LocalCard } from "./cards";
import { can, getSettings } from "./settings";

const byName = (a: LocalCard, b: LocalCard) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/**
 * "Recently used" order is frozen per app run: opening a card marks it used, and re-sorting on the way back
 * would make it jump under your finger (same rule as the web). The next app start picks up fresh usage.
 */
const usedAtAtLoad = new Map<string, string>();
const usedAt = (c: LocalCard) => {
  if (!usedAtAtLoad.has(c.id)) usedAtAtLoad.set(c.id, c.lastUsedAt ?? "");
  return usedAtAtLoad.get(c.id)!;
};
const byRecent = (a: LocalCard, b: LocalCard) => usedAt(b).localeCompare(usedAt(a)) || byName(a, b);

/** The comparator for a sort. "custom" reads the dragged order from settings (pass it to re-sort when it changes). */
export const sortCards = (sort: WalletSort, order: readonly string[] = getSettings().cardOrder.ids) =>
  sort === "recent" ? byRecent : sort === "custom" && can("cardOrder") ? byCustomOrder<LocalCard>(order) : byName;

/**
 * The cards in the order the wallet shows them (and the widgets list them): the user's sort, favourites first,
 * then grouped by category when grouping is on.
 */
export function walletOrder(cards: readonly LocalCard[]): LocalCard[] {
  const s = getSettings();
  const sorted = [...cards].sort(sortCards(s.sort));
  return cardSections(sorted, s.group && can("categories")).flatMap((x) => x.cards);
}
