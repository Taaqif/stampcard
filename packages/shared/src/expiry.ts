/** Parse YYYY-MM-DD as a local calendar date (not UTC midnight, which shifts a day in some timezones). */
export function parseDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, d!);
}

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const formatDay = (iso: string) =>
  parseDate(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** `short`: for tight spaces next to a calendar icon ("Expired", "Today", "5d", "Dec 1"). */
export type ExpiryStatus = { state: "expired" | "soon" | "ok"; days: number; label: string; short: string };

const shortDay = (iso: string) => parseDate(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** "soon" = within 30 days. A card is valid through its expiry day. */
export function expiryStatus(iso: string | null): ExpiryStatus | null {
  if (!iso) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((parseDate(iso).getTime() - today.getTime()) / 86_400_000);
  if (days < 0) return { state: "expired", days, label: `Expired ${formatDay(iso)}`, short: "Expired" };
  if (days === 0) return { state: "soon", days, label: "Expires today", short: "Today" };
  if (days <= 30) return { state: "soon", days, label: `Expires in ${days} day${days === 1 ? "" : "s"}`, short: `${days}d` };
  return { state: "ok", days, label: `Expires ${formatDay(iso)}`, short: shortDay(iso) };
}
