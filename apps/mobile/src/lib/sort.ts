import type { WalletSort } from "@stampcard/shared";
import type { LocalCard } from "./cards";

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

export const sortCards = (sort: WalletSort) => (sort === "recent" ? byRecent : byName);
