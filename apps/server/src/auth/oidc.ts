import * as client from "openid-client";
import { env } from "../env";

let configPromise: Promise<client.Configuration> | undefined;

export const oidcRedirectUri = () => `${env.PUBLIC_URL}/api/auth/oidc/callback`;

/** Lazily discover the provider; retried on next call if discovery fails (e.g. IdP was down at boot). */
export function getOidcConfig(): Promise<client.Configuration> {
  if (!env.OIDC_ENABLED) throw new Error("OIDC is disabled");
  configPromise ??= client
    .discovery(
      new URL(env.OIDC_ISSUER!),
      env.OIDC_CLIENT_ID!,
      env.OIDC_CLIENT_SECRET || undefined,
      env.OIDC_CLIENT_SECRET ? undefined : client.None(),
      env.OIDC_ALLOW_INSECURE ? { execute: [client.allowInsecureRequests] } : undefined,
    )
    .catch((err) => {
      configPromise = undefined;
      throw err;
    });
  return configPromise;
}

export async function beginLogin() {
  const config = await getOidcConfig();
  const codeVerifier = client.randomPKCECodeVerifier();
  const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
  const state = client.randomState();
  const nonce = client.randomNonce();
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: oidcRedirectUri(),
    scope: env.OIDC_SCOPES,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    state,
    nonce,
  });
  return { url, state, nonce, codeVerifier };
}

export type OidcIdentity = {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  groups: string[];
};

export async function completeLogin(
  callbackUrl: URL,
  expected: { state: string; nonce: string; codeVerifier: string },
): Promise<OidcIdentity> {
  const config = await getOidcConfig();
  const tokens = await client.authorizationCodeGrant(config, callbackUrl, {
    pkceCodeVerifier: expected.codeVerifier,
    expectedState: expected.state,
    expectedNonce: expected.nonce,
    idTokenExpected: true,
  });
  const idClaims = tokens.claims();
  if (!idClaims) throw new Error("Provider returned no ID token");

  let claims: Record<string, unknown> = { ...idClaims };
  try {
    const info = await client.fetchUserInfo(config, tokens.access_token, idClaims.sub);
    claims = { ...claims, ...info };
  } catch {
    // userinfo is optional; ID token claims are enough
  }

  const rawGroups = claims[env.OIDC_GROUPS_CLAIM];
  const groups = Array.isArray(rawGroups) ? rawGroups.map(String) : typeof rawGroups === "string" ? [rawGroups] : [];
  const email = typeof claims.email === "string" ? claims.email.toLowerCase() : null;
  const name =
    (typeof claims.name === "string" && claims.name) ||
    (typeof claims.preferred_username === "string" && claims.preferred_username) ||
    null;

  return {
    subject: `${config.serverMetadata().issuer}|${idClaims.sub}`,
    email,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
    name,
    groups,
  };
}
