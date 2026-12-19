import { z } from "zod";

const bool = (def: boolean) =>
  z
    .enum(["true", "false", "1", "0", "yes", "no", ""])
    .optional()
    .transform((v) => (v === undefined || v === "" ? def : ["true", "1", "yes"].includes(v)));

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    PORT: z.coerce.number().int().default(3000),
    HOST: z.string().default("0.0.0.0"),
    PUBLIC_URL: z.string().url().default("http://localhost:5173"),
    INSTANCE_NAME: z.string().default("Stamp Card"),
    DATABASE_URL: z.string().min(1),
    WEB_DIST: z.string().optional(),

    SESSION_TTL_DAYS: z.coerce.number().int().positive().default(90),
    MAX_UPLOAD_MB: z.coerce.number().positive().default(20),
    /** Tell admins when a newer release exists on GitHub (one request every few hours; nothing about you is sent). */
    UPDATE_CHECK_ENABLED: bool(true),
    /** Let the server fetch a merchant's website to find its logo. Never reaches private/internal addresses. */
    LOGO_LOOKUP_ENABLED: bool(true),
    PUBLIC_LINKS_ENABLED: bool(true),
    /**
     * Optional. Encrypts what the server keeps so it can show things again later (public link addresses). Unset:
     * they're stored as they are. Changed or removed later: existing links still work, but can't be copied again.
     */
    ENCRYPTION_KEY: z
      .string()
      .optional()
      .transform((v) => v || undefined)
      .refine((v) => v === undefined || v.length >= 32, "ENCRYPTION_KEY must be at least 32 characters (try: openssl rand -hex 32)"),

    AUTH_LOCAL_ENABLED: bool(true),
    AUTH_REGISTRATION_ENABLED: bool(false),

    OIDC_ENABLED: bool(false),
    OIDC_ISSUER: z.string().url().optional(),
    OIDC_CLIENT_ID: z.string().optional(),
    OIDC_CLIENT_SECRET: z.string().optional(),
    OIDC_SCOPES: z.string().default("openid email profile"),
    OIDC_BUTTON_LABEL: z.string().default("Sign in with SSO"),
    OIDC_AUTO_REGISTER: bool(true),
    OIDC_ADMIN_GROUP: z.string().optional(),
    OIDC_GROUPS_CLAIM: z.string().default("groups"),
    OIDC_ALLOW_INSECURE: bool(false),

    /** Custom URL schemes the mobile app may use as an OIDC return target. */
    APP_REDIRECT_SCHEMES: z.string().default("stampcard"),
  })
  .superRefine((e, ctx) => {
    if (e.OIDC_ENABLED) {
      for (const k of ["OIDC_ISSUER", "OIDC_CLIENT_ID"] as const) {
        if (!e[k]) ctx.addIssue({ code: "custom", path: [k], message: `${k} is required when OIDC_ENABLED=true` });
      }
    }
    if (!e.AUTH_LOCAL_ENABLED && !e.OIDC_ENABLED) {
      ctx.addIssue({ code: "custom", path: ["AUTH_LOCAL_ENABLED"], message: "Enable local auth, OIDC, or both" });
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid configuration:");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  PUBLIC_URL: parsed.data.PUBLIC_URL.replace(/\/+$/, ""),
  secureCookies: parsed.data.PUBLIC_URL.startsWith("https://"),
  appRedirectSchemes: parsed.data.APP_REDIRECT_SCHEMES.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
};
export type Env = typeof env;
