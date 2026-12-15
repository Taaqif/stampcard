import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { requireAuth, type AppEnv } from "../auth/session";
import { env } from "../env";
import { fetchLogoFromUrl, lookupLogos } from "../lib/logo-lookup";
import { rateLimit } from "../lib/rate-limit";
import { SafeFetchError } from "../lib/safe-fetch";

const body = z.object({ website: z.string().trim().min(1).max(2048) });

/** Returns every usable logo found (best first) as data URLs; the user picks one and it uploads with the card. */
export const logoRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .post("/lookup", rateLimit({ windowMs: 60_000, max: 20 }), async (c) => {
    if (!env.LOGO_LOOKUP_ENABLED) throw new HTTPException(404, { message: "Logo lookup is disabled on this server" });
    const { website } = body.parse(await c.req.json());
    try {
      return c.json(await lookupLogos(website), 200, { "cache-control": "no-store" });
    } catch (err) {
      if (err instanceof SafeFetchError) throw new HTTPException(422, { message: err.message });
      throw err;
    }
  })
  .post("/fetch", rateLimit({ windowMs: 60_000, max: 20 }), async (c) => {
    if (!env.LOGO_LOOKUP_ENABLED) throw new HTTPException(404, { message: "Logo lookup is disabled on this server" });
    const { url } = z.object({ url: z.string().trim().min(1).max(2048) }).parse(await c.req.json());
    try {
      return c.json(await fetchLogoFromUrl(url), 200, { "cache-control": "no-store" });
    } catch (err) {
      if (err instanceof SafeFetchError) throw new HTTPException(422, { message: err.message });
      throw err;
    }
  });
