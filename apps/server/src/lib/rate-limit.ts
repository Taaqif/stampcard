import type { MiddlewareHandler } from "hono";
import { HTTPException } from "hono/http-exception";

/** Tiny fixed-window in-memory limiter. Good enough for a single self-hosted instance. */
export function rateLimit(opts: { windowMs: number; max: number }): MiddlewareHandler {
  const hits = new Map<string, { count: number; reset: number }>();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, opts.windowMs).unref();

  return async (c, next) => {
    const ip =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? c.req.header("x-real-ip") ?? "unknown";
    const now = Date.now();
    const entry = hits.get(ip);
    if (!entry || entry.reset < now) hits.set(ip, { count: 1, reset: now + opts.windowMs });
    else if (++entry.count > opts.max) throw new HTTPException(429, { message: "Too many attempts, try again later" });
    await next();
  };
}
