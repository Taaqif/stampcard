/**
 * Keeps the web app on the server's release whenever there's a connection. Offline, the cached copy runs.
 *
 * - Page loads go to the network first (vite.config.ts), and only fall back to the cached shell when the network
 *   fails: a reload while online runs what the server has.
 * - The app asks the server for its version (on open, on coming back to the foreground, when the connection
 *   returns, and every few minutes) and, if it's behind, reloads straight away instead of waiting for the new
 *   service worker to finish installing in the background. If a reload didn't bring it up to date, the service
 *   worker and its cached shell are dropped and it reloads again; after that it waits an hour (no reload loops).
 * - A new service worker taking over also reloads the app, and so does a lazy-loaded part failing to load because
 *   the server has moved on to another release.
 * Reloads wait while a card is being added or edited (until you leave that screen or the app), so nothing typed is lost.
 */
const POLL = 5 * 60 * 1000;
/**
 * localStorage: the update in progress, { server, app, attempts, at }. Kept across launches (an installed app starts a
 * new session each time) so a mismatch that reloading can't fix doesn't reload twice on every launch: after both
 * attempts it waits GIVE_UP before trying that version again.
 */
const ATTEMPT = "stampcard-update-attempt";
const GIVE_UP = 60 * 60 * 1000;
type Attempt = { server: string; app: string; attempts: number; at: number };
function readAttempt(): Attempt | null {
  try {
    return JSON.parse(localStorage.getItem(ATTEMPT) ?? "null") as Attempt | null;
  } catch {
    return null;
  }
}
/** Caches that hold data (offline copies of cards, logos): kept when the app's own files are dropped. */
const DATA_CACHES = new Set(["api", "card-logos"]);

const editing = () => /^\/cards\/(new|[^/]+\/edit)\/?$/.test(location.pathname);

let reloading = false;
let pending = false;
function reloadWhenSafe() {
  if (reloading || pending) return;
  const go = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };
  if (!editing()) return go();
  // Once only, however many checks ask for it meanwhile.
  pending = true;
  const later = () => {
    if (document.visibilityState === "hidden" || !editing()) go();
  };
  document.addEventListener("visibilitychange", later);
  window.addEventListener("popstate", later);
  // In-app navigation (e.g. Save → the card) doesn't fire popstate: look again now and then.
  setInterval(() => {
    if (!editing()) go();
  }, 2000);
}

let registration: ServiceWorkerRegistration | undefined;

/** Compare with the server's version and catch up if this copy is behind. */
async function checkVersion() {
  if (!navigator.onLine || reloading) return;
  let server: string | undefined;
  try {
    // ?live: the service worker leaves this one alone (vite.config.ts), so a slow network can't answer it with a
    // cached, out-of-date version. no-store: past the browser's HTTP cache too.
    const res = await fetch("/api/server-info?live=1", { cache: "no-store", headers: { accept: "application/json" } });
    if (!res.ok) return;
    server = ((await res.json()) as { version?: string }).version;
  } catch {
    return; // offline or server down: keep running the cached copy
  }
  const app = __APP_VERSION__;
  if (!server || server === app) {
    localStorage.removeItem(ATTEMPT);
    return;
  }
  const prev = readAttempt();
  const same = prev?.server === server && prev.app === app;
  const attempts = same && Date.now() - prev.at < GIVE_UP ? prev.attempts : 0;
  if (attempts >= 2) return; // tried both ways for this version lately: don't loop
  localStorage.setItem(ATTEMPT, JSON.stringify({ server, app, attempts: attempts + 1, at: Date.now() } satisfies Attempt));
  if (attempts === 1) {
    // A reload didn't do it: something kept serving the old files. Drop the service worker and the app's cached
    // files (not the offline data), so the next load comes straight from the server.
    try {
      for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
      for (const key of await caches.keys()) if (!DATA_CACHES.has(key)) await caches.delete(key);
    } catch {
      /* reload anyway */
    }
  } else {
    void registration?.update().catch(() => {});
  }
  reloadWhenSafe();
}

export function registerServiceWorker() {
  if (import.meta.env.DEV || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  // No controller yet = first visit: the worker that takes over is this same release, nothing to reload.
  const hadController = !!sw.controller;
  sw.addEventListener("controllerchange", () => {
    if (hadController) reloadWhenSafe();
  });

  // A lazy-loaded part of the app (scanner, admin…) failed to load: usually this copy is older than the server,
  // whose release no longer has that file. Check, which reloads onto the current release if so.
  window.addEventListener("vite:preloadError", () => void checkVersion());

  const check = () => {
    void checkVersion();
    void registration?.update().catch(() => {});
  };
  void checkVersion();
  setInterval(check, POLL);
  window.addEventListener("online", check);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });

  const register = () =>
    sw
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        registration = reg;
      })
      .catch(() => {});
  if (document.readyState === "complete") void register();
  else window.addEventListener("load", () => void register(), { once: true });
}
