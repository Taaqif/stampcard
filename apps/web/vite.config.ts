import path from "node:path";
import { version as packageVersion } from "./package.json";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const MOBILE_SRC = path.resolve(__dirname, "../mobile/src");
const LAB = path.resolve(__dirname, "./src/widget-lab");

/**
 * Dev-only /widget-lab: load the mobile app's real widget module, swapping the native widget primitives and the
 * SQLite-backed data module for web stand-ins.
 */
function widgetLab(): Plugin {
  return {
    name: "stampcard-widget-lab",
    apply: "serve",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "virtual:mobile-widgets") return path.join(MOBILE_SRC, "widgets/android/widgets.tsx");
      if (!importer?.startsWith(MOBILE_SRC)) return null;
      if (source === "react-native-android-widget") return path.join(LAB, "android-widget-shim.tsx");
      if (source === "../data" && importer.endsWith("widgets/android/widgets.tsx")) return path.join(LAB, "data-shim.ts");
      return null;
    },
  };
}

export default defineConfig({
  plugins: [
    widgetLab(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      // Registered by src/lib/service-worker.ts, which also reloads the app onto a new release.
      injectRegister: false,
      includeAssets: ["favicon.svg", "favicon-32.png", "apple-touch-icon.png", "brand/*.svg"],
      manifest: {
        id: "/",
        name: "Stamp Card",
        short_name: "Stamp Card",
        description: "Your loyalty cards, on your own server.",
        theme_color: "#0F1115",
        background_color: "#0F1115",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        scope: "/",
        categories: ["lifestyle", "shopping", "utilities"],
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: "brand/icon-charcoal.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
        ],
        shortcuts: [{ name: "Add a card", url: "/cards/new", icons: [{ src: "pwa-192.png", sizes: "192x192" }] }],
        lang: "en",
        dir: "ltr",
        display_override: ["standalone", "minimal-ui"],
        // Opening the installed app again (icon, shortcut) brings back the open window rather than a second one.
        launch_handler: { client_mode: ["navigate-existing", "auto"] },
        prefer_related_applications: false,
        screenshots: [
          { src: "screenshots/wide-light.png", sizes: "2560x1600", type: "image/png", form_factor: "wide", label: "Your cards" },
          { src: "screenshots/wide-dark.png", sizes: "2560x1600", type: "image/png", form_factor: "wide", label: "Your cards, dark" },
        ],
      },
      workbox: {
        // App shell (incl. lazy chunks such as the scanner and the fonts) is precached, so the app opens offline.
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,ico,webmanifest}"],
        // Install-prompt screenshots: never needed offline.
        globIgnores: ["screenshots/**"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // No navigateFallback (vite-plugin-pwa adds one unless it's null): it would answer every page load from
        // the precached, possibly old, shell. Page loads are handled by the "app-shell" route below.
        navigateFallback: null,
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            // Page loads: the server's index.html whenever the network works, so a load while online always runs
            // the server's release (no timeout: a slow server still beats an old copy). Only when the request fails
            // (offline): the last shell seen, else the precached one. Every route is the same SPA shell, so they
            // share one cache entry.
            urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/api/"),
            handler: "NetworkFirst",
            options: {
              cacheName: "app-shell",
              cacheableResponse: { statuses: [200] },
              plugins: [
                { cacheKeyWillBeUsed: async () => "/index.html" },
                {
                  handlerDidError: async () =>
                    (await caches.match("/index.html", { ignoreSearch: true })) ?? Response.error(),
                },
              ],
            },
          },
          {
            // Logo URLs carry ?v=<updatedAt>, so a given URL never changes: serve from cache first.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/api\/cards\/[^/]+\/logo$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "card-logos",
              expiration: { maxEntries: 500, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Data the app needs to start: fresh when online, last copy when not. (React Query also persists it;
            // this covers a cold start before that cache has loaded.) Cleared on sign-out.
            urlPattern: ({ url, sameOrigin, request }) =>
              sameOrigin &&
              request.method === "GET" &&
              // ?live: the app's version check (lib/service-worker.ts), which must see the server's answer or none.
              ((url.pathname === "/api/server-info" && !url.searchParams.has("live")) ||
                url.pathname === "/api/auth/me" ||
                url.pathname === "/api/cards" ||
                /^\/api\/cards\/[^/]+$/.test(url.pathname)),
            handler: "NetworkFirst",
            options: {
              cacheName: "api",
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 200 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  // The release version (APP_VERSION, set by the Docker build), else this package's.
  define: { __APP_VERSION__: JSON.stringify(process.env.APP_VERSION || packageVersion) },
  build: { chunkSizeWarningLimit: 2000 },
  resolve: {
    alias: [
      {
        // "@/…" means the importing app's own src: the widget lab (dev) pulls in mobile files that use it too.
        find: /^@\/(.*)$/,
        replacement: "$1",
        customResolver(source, importer) {
          const base = importer?.startsWith(MOBILE_SRC) ? MOBILE_SRC : path.resolve(__dirname, "./src");
          return this.resolve(path.join(base, source), importer, { skipSelf: true });
        },
      },
    ],
    dedupe: ["react", "react-dom"],
  },
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://localhost:3000" } },
  },
});
