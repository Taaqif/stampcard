import { readFile } from "node:fs/promises";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app";
import { purgeExpired } from "./auth/session";
import { closeDb } from "./db";
import { runMigrations } from "./db/migrate";
import { env } from "./env";

await runMigrations();
console.log("Database migrations up to date");
if (env.DEMO_MODE) {
  const { startDemo } = await import("./demo");
  await startDemo();
}

const app = createApp();

// In production the server also serves the built web app (single container).
if (env.WEB_DIST) {
  const root = path.relative(process.cwd(), env.WEB_DIST);
  const indexHtml = await readFile(path.join(env.WEB_DIST, "index.html"), "utf8");
  // Cache headers are set before serveStatic answers: its onFound hook runs after the response is built, so headers
  // set there never reached the browser.
  // Hashed /assets/* never change: cache for good.
  app.use("/assets/*", async (c, next) => {
    c.header("cache-control", "public, max-age=31536000, immutable");
    await next();
  });
  // The page, the service worker and the manifest must always be checked with the server, or browsers and proxies
  // may hand out an old release.
  app.use("*", async (c, next) => {
    if (/^\/(?:|index\.html|sw\.js|registerSW\.js|manifest\.webmanifest)$/.test(c.req.path)) c.header("cache-control", "no-cache");
    await next();
  });
  app.use("*", serveStatic({ root }));
  // A file from another release (an old tab loading a lazy chunk): a real 404, not the page, so the app can tell
  // and reload onto the current release.
  app.get("/assets/*", (c) => c.text("Not found", 404, { "cache-control": "no-store" }));
  // SPA fallback for client-side routes.
  app.get("*", (c) => c.html(indexHtml, 200, { "cache-control": "no-cache" }));
}

setInterval(() => purgeExpired().catch((e) => console.error("purge failed", e)), 3_600_000).unref();

const server = serve({ fetch: app.fetch, port: env.PORT, hostname: env.HOST }, (info) => {
  console.log(`Stamp Card listening on http://${info.address}:${info.port} (public URL ${env.PUBLIC_URL})`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close();
    closeDb().finally(() => process.exit(0));
  });
}
