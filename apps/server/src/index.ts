import { readFile } from "node:fs/promises";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app";
import { purgeExpired } from "./auth/session";
import { sqlClient } from "./db";
import { runMigrations } from "./db/migrate";
import { env } from "./env";

await runMigrations();
console.log("Database migrations up to date");

const app = createApp();

// In production the server also serves the built web app (single container).
if (env.WEB_DIST) {
  const root = path.relative(process.cwd(), env.WEB_DIST);
  const indexHtml = await readFile(path.join(env.WEB_DIST, "index.html"), "utf8");
  app.use(
    "/assets/*",
    serveStatic({
      root,
      onFound: (_p, c) => c.header("cache-control", "public, max-age=31536000, immutable"),
    }),
  );
  app.use("*", serveStatic({ root }));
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
    sqlClient.end({ timeout: 5 }).finally(() => process.exit(0));
  });
}
