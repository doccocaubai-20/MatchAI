import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";

export const GOOGLE_CALLBACK = "/api/auth/google/callback";

export function googleConfig(production: boolean) {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!id || !secret) return null;
  try {
    const redirect = new URL(process.env.GOOGLE_OAUTH_REDIRECT_URI ??
      (production
        ? "https://roommatematch-pilot.vercel.app" + GOOGLE_CALLBACK
        : "http://localhost:8000" + GOOGLE_CALLBACK));
    if (redirect.pathname !== GOOGLE_CALLBACK || redirect.username || redirect.password ||
      redirect.search || redirect.hash || (production && redirect.protocol !== "https:") ||
      !["https:", "http:"].includes(redirect.protocol)) return null;
    return { id, redirect, client: new OAuth2Client(id, secret, redirect.href) };
  } catch {
    return null;
  }
}

export type GoogleConfig = NonNullable<ReturnType<typeof googleConfig>>;

export function googleConsent(config: GoogleConfig, state: string, nonce: string, challenge: string) {
  return config.client.generateAuthUrl({
    scope: ["openid", "email", "profile"],
    access_type: "online",
    prompt: "select_account",
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: CodeChallengeMethod.S256,
  });
}

export async function googleIdentity(config: GoogleConfig, code: string, verifier: string, nonce: string) {
  const { tokens } = await config.client.getToken({ code, codeVerifier: verifier });
  if (!tokens.id_token) return null;
  const ticket = await config.client.verifyIdToken({ idToken: tokens.id_token, audience: config.id });
  const identity = ticket.getPayload();
  if (!identity?.sub || !identity.email || identity.email_verified !== true || identity.nonce !== nonce) return null;
  return { subject: identity.sub, email: identity.email, name: identity.name ?? "" };
}
