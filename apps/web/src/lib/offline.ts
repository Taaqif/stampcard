import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import type { Query } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/**
 * Offline support, in two layers:
 *  - the service worker (vite.config.ts) precaches the app shell and caches card logos, so the app opens with
 *    no connection;
 *  - React Query's cache of the signed-in user, server info and cards is persisted to localStorage, so after one
 *    online login the wallet and every card (barcode, number, fields) render offline, even after a restart.
 * Writes need the server; while offline they fail fast with a clear message (see api.ts).
 */

const STORAGE_KEY = "stampcard-offline-cache";
/** Cached data older than this is dropped on start-up. */
export const OFFLINE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
/** Bump when the shape of cached data changes, so old caches are discarded instead of misread. */
export const CACHE_BUSTER = "v1";

export const persister = createSyncStoragePersister({ storage: window.localStorage, key: STORAGE_KEY });

const PERSISTED_KEYS = new Set(["me", "server-info", "cards"]);
/**
 * Only what's needed to use cards offline; admin lists etc. stay memory-only. Keyed on having data, not on
 * status: a refetch that fails offline flips a query to "error" but it still holds the last good data, which is
 * exactly what must survive.
 */
export const shouldPersistQuery = (q: Query) =>
  q.state.data !== undefined && PERSISTED_KEYS.has(String(q.queryKey[0]));

/** Runtime caches the service worker fills with private data (see vite.config.ts). */
const PRIVATE_SW_CACHES = ["api", "card-logos"];

/** Sign-out / session ended: remove every offline copy of the user's data from this device. */
export async function clearOfflineData() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
  if ("caches" in window) await Promise.all(PRIVATE_SW_CACHES.map((name) => caches.delete(name))).catch(() => {});
}

const subscribe = (fn: () => void) => {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
};

/** navigator.onLine as React state. ("Online" can still mean a dead network; requests also handle that.) */
export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * Fetch every card's logo once while online, so the service worker has them all for offline use (it otherwise only
 * keeps logos that have been shown). Logo URLs change with the card, so each version is fetched once; the
 * service worker answers repeats from its cache. Quietly, a few at a time, when the browser is idle.
 */
const warmed = new Set<string>();
export function warmLogos(cards: readonly { id: string; hasLogo: boolean; updatedAt: string }[]) {
  if (!navigator.onLine || !("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return;
  const urls = cards
    .filter((c) => c.hasLogo)
    .map((c) => `/api/cards/${c.id}/logo?v=${encodeURIComponent(c.updatedAt)}`)
    .filter((u) => !warmed.has(u));
  if (!urls.length) return;
  urls.forEach((u) => warmed.add(u));
  const idle = (fn: () => void) =>
    "requestIdleCallback" in window ? window.requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 1500);
  idle(() => {
    let next = 0;
    const worker = async () => {
      while (next < urls.length) {
        const u = urls[next++]!;
        try {
          await fetch(u, { credentials: "same-origin" });
        } catch {
          warmed.delete(u); // try again next time
        }
      }
    };
    void Promise.all([worker(), worker(), worker()]);
  });
}
