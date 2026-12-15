/**
 * Registers the service worker and keeps the open app on the newest release whenever there's a connection.
 *
 * Page loads go to the network first (vite.config.ts), so opening or reloading the app runs the latest release;
 * the cached shell is only for offline. An app that stays open (an installed PWA is rarely reloaded) checks for
 * a new release on open, when it comes back to the foreground, when the connection returns and hourly, and
 * reloads as soon as the new worker takes over: unless a card is being edited, then on leaving that screen or
 * the app, so nothing typed is lost.
 */
const HOUR = 60 * 60 * 1000;
const editing = () => /^\/cards\/(new|[^/]+\/edit)\/?$/.test(location.pathname);

export function registerServiceWorker() {
  if (import.meta.env.DEV || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  // No controller yet = first visit: the worker that takes over is this same release, nothing to reload.
  const hadController = !!sw.controller;
  let reloading = false;
  const reload = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };
  sw.addEventListener("controllerchange", () => {
    if (!hadController) return;
    if (!editing()) return reload();
    const later = () => {
      if (document.visibilityState === "hidden" || !editing()) reload();
    };
    document.addEventListener("visibilitychange", later);
    window.addEventListener("popstate", later);
  });
  window.addEventListener("load", () => {
    sw.register("/sw.js", { scope: "/" })
      .then((reg) => {
        const check = () => void reg.update().catch(() => {});
        setInterval(check, HOUR);
        window.addEventListener("online", check);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") check();
        });
      })
      .catch(() => {});
  });
}
