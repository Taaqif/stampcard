import type { ServerInfo } from "@stampcard/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { ZodError } from "zod";
import { csrfGuard, type AppEnv } from "./auth/session";
import { env } from "./env";
import { adminRoutes, householdRoutes } from "./routes/admin";
import { authRoutes, registrationOpen, userCount } from "./routes/auth";
import { cardRoutes } from "./routes/cards";
import { importRoutes } from "./routes/import";
import { logoRoutes } from "./routes/logos";

/** The release version: set by the Docker build (APP_VERSION), else the package version when run from source. */
export const VERSION = process.env.APP_VERSION || process.env.npm_package_version || "0.1.0";

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use(logger());
  app.use(secureHeaders({ crossOriginResourcePolicy: "same-origin" }));

  const api = new Hono<AppEnv>()
    .use(bodyLimit({ maxSize: env.MAX_UPLOAD_MB * 1024 * 1024 }))
    .use(csrfGuard)
    .get("/health", (c) => c.json({ ok: true }))
    .get("/server-info", async (c) =>
      c.json<ServerInfo>({
        name: "stampcard",
        version: VERSION,
        instanceName: env.INSTANCE_NAME,
        auth: {
          local: env.AUTH_LOCAL_ENABLED,
          registration: await registrationOpen(),
          setupRequired: (await userCount()) === 0,
          oidc: { enabled: env.OIDC_ENABLED, buttonLabel: env.OIDC_BUTTON_LABEL },
        },
        features: { logoLookup: env.LOGO_LOOKUP_ENABLED },
      }),
    )
    .route("/auth", authRoutes)
    .route("/cards", cardRoutes)
    .route("/household", householdRoutes)
    .route("/import", importRoutes)
    .route("/logos", logoRoutes)
    .route("/admin", adminRoutes);

  app.route("/api", api);
  // Unknown API paths must 404 as JSON, not fall through to the SPA.
  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

  app.onError((err, c) => {
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return c.json({ error: first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input" }, 400);
    }
    if (err instanceof HTTPException) {
      return c.json({ error: err.message || "Error" }, err.status);
    }
    if (err instanceof SyntaxError) return c.json({ error: "Malformed request body" }, 400);
    console.error(err);
    return c.json({ error: "Internal server error" }, 500);
  });

  return app;
}
