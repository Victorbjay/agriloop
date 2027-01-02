import 'server-only';
import { requireEnv } from './env';

/** Interswitch identity (NIN) service configuration, server only. */
export function identityConfig() {
  return {
    passportUrl: requireEnv('INTERSWITCH_PASSPORT_URL'),
    identityBaseUrl: requireEnv('INTERSWITCH_IDENTITY_BASE_URL'),
    clientId: requireEnv('INTERSWITCH_CLIENT_ID'),
    clientSecret: requireEnv('INTERSWITCH_SECRET_KEY'),
  };
}

/** OAuth2 client-credentials token for the identity service. Throws on failure. */
export async function getIdentityAccessToken(): Promise<string> {
  const cfg = identityConfig();
  const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
  const res = await fetch(`${cfg.passportUrl}/passport/config/v2/tokens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: `Basic ${basic}`,
    },
    body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'profile' }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Identity service authentication failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Identity service returned no access token.');
  }
  return data.access_token;
}
