/**
 * Card categories: each person files cards under their own (like favourites). Presets to pick from; any other
 * name works too. Grouping (optional, per view) shows favourites first, then one group per category in A–Z order,
 * then the cards with none. Inside every group the cards keep the user's own order (A–Z, recent, or dragged).
 */
export const CATEGORY_PRESETS = [
  "Shopping",
  "Groceries",
  "Food & drink",
  "Travel",
  "Fuel",
  "Health & beauty",
  "Entertainment",
  "Membership",
] as const;

/** Heading for cards with no category, when grouped. */
export const NO_CATEGORY = "Other";

/** A category as typed: trimmed and single-spaced; empty means none. Matches a preset or existing one regardless of case. */
export function normalizeCategory(input: string | null | undefined, known: readonly string[] = []): string | null {
  const s = (input ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  if (!s) return null;
  const same = [...CATEGORY_PRESETS, ...known].find((k) => k.toLowerCase() === s.toLowerCase());
  return same ?? s;
}

/** Every category in use, A–Z (for suggestions and filters). */
export function categoriesOf(cards: readonly { category?: string | null }[]): string[] {
  const set = new Set<string>();
  for (const c of cards) if (c.category) set.add(c.category);
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export type CardSection<C> = { key: string; title: string | null; cards: C[] };

/**
 * The cards as shown: favourites first, then the rest, either as one list or one group per category (A–Z, cards
 * with none last). `cards` must already be in the user's order; every group keeps it. Empty groups are left out.
 * The app's widgets list cards in this same order.
 */
export function cardSections<C extends { favorite: boolean; category?: string | null }>(
  cards: readonly C[],
  group: boolean,
): CardSection<C>[] {
  const favs = cards.filter((c) => c.favorite);
  const rest = cards.filter((c) => !c.favorite);
  const out: CardSection<C>[] = [{ key: "fav", title: "Favourites", cards: favs }];
  if (!group) out.push({ key: "all", title: favs.length ? "All cards" : null, cards: rest });
  else {
    for (const name of categoriesOf(rest)) out.push({ key: `cat:${name}`, title: name, cards: rest.filter((c) => c.category === name) });
    const none = rest.filter((c) => !c.category);
    // Nothing categorised yet: no point calling the whole list "Other".
    out.push({ key: "cat:", title: none.length === rest.length ? (favs.length ? "All cards" : null) : NO_CATEGORY, cards: none });
  }
  return out.filter((s) => s.cards.length);
}
