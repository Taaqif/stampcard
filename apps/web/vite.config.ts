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
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Stamp Card",
        short_name: "Stamp Card",
        description: "Your loyalty cards, on your own server.",
        theme_color: "#0a0a0a",
        background_color: "#0a0a0a",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//],
        // Cache card list + logos so cards still show at a checkout with no signal.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname === "/api/cards" || /^\/api\/cards\/[^/]+\/logo$/.test(url.pathname),
            handler: "NetworkFirst",
            options: { cacheName: "cards", networkTimeoutSeconds: 3, expiration: { maxEntries: 500 } },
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
