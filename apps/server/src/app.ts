import { API_LEVEL, CAPABILITIES, type ServerInfo } from "@stampcard/shared";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { ZodError } from "zod";
import { csrfGuard, type AppEnv } from "./auth/session";
import { env } from "./env";
import { VERSION } from "./version";
import { adminRoutes } from "./routes/admin";
import { householdRoutes } from "./routes/households";
import { inviteRoutes } from "./routes/invites";
import { publicRoutes, sharingRoutes } from "./routes/sharing";
import { authRoutes, registrationOpen, userCount } from "./routes/auth";
import { cardRoutes } from "./routes/cards";
import { importRoutes } from "./routes/import";
import { logoRoutes } from "./routes/logos";

export { VERSION };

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
        apiLevel: API_LEVEL,
        instanceName: env.INSTANCE_NAME,
        auth: {
          local: env.AUTH_LOCAL_ENABLED,
          registration: await registrationOpen(),
          setupRequired: (await userCount()) === 0,
          oidc: { enabled: env.OIDC_ENABLED, buttonLabel: env.OIDC_BUTTON_LABEL },
        },
        features: { logoLookup: env.LOGO_LOOKUP_ENABLED, publicLinks: env.PUBLIC_LINKS_ENABLED },
        capabilities: [...CAPABILITIES],
      }),
    )
    .route("/auth", authRoutes)
    .route("/cards", cardRoutes)
    .route("/cards", sharingRoutes)
    .route("/households", householdRoutes)
    .route("/invites", inviteRoutes)
    .route("/public", publicRoutes)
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
