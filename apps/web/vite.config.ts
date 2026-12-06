import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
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
      },
      workbox: {
        // App shell (incl. lazy chunks such as the scanner and the fonts) is precached, so the app opens offline.
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,ico,webmanifest}"],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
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
              (url.pathname === "/api/server-info" ||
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
  build: { chunkSizeWarningLimit: 2000 },
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://localhost:3000" } },
  },
});
