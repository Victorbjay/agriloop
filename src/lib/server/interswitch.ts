import 'server-only';
import { createHash } from 'crypto';
import { requireEnv } from './env';

/**
 * Interswitch integration, server only.
 *
 * All secrets come from the environment and are required: there are no
 * fallback keys or merchant codes in source. INTERSWITCH_MODE selects the
 * sandbox (TEST, default) or live (LIVE) endpoints.
 */

export type InterswitchMode = 'TEST' | 'LIVE';

export function interswitchMode(): InterswitchMode {
  const mode = (process.env.INTERSWITCH_MODE ?? 'TEST').toUpperCase();
  if (mode !== 'TEST' && mode !== 'LIVE') {
    throw new Error('INTERSWITCH_MODE must be TEST or LIVE.');
  }
  return mode;
}

export function interswitchConfig() {
  const mode = interswitchMode();
  return {
    mode,
    merchantCode: requireEnv('INTERSWITCH_MERCHANT_CODE'),
    payItemId: requireEnv('INTERSWITCH_PAY_ITEM_ID'),
    hashKey: requireEnv('INTERSWITCH_HASH_KEY'),
    // Web Checkout requery host. Confirm the live host with Interswitch before go-live.
    requeryBase: mode === 'LIVE' ? 'https://webpay.interswitchng.com' : 'https://sandbox.interswitchng.com',
  };
}

/**
 * SHA-512 hash the Web Checkout request must carry.
 * Formula as used by the existing integration: txn_ref + merchant_code +
 * pay_item_id + amount(kobo) + redirect_url + hash_key.
 */
export function checkoutHash(params: {
  txnRef: string;
  merchantCode: string;
  payItemId: string;
  amountKobo: number;
  redirectUrl: string;
  hashKey: string;
}): string {
  const raw = `${params.txnRef}${params.merchantCode}${params.payItemId}${params.amountKobo}${params.redirectUrl}${params.hashKey}`;
  return createHash('sha512').update(raw).digest('hex');
}

export type RequeryOutcome =
  | { state: 'approved'; paymentReference: string; amountKobo: number }
  | { state: 'pending'; responseCode: string }
  | { state: 'failed'; responseCode: string };

/**
 * Ask Interswitch what happened to a transaction. The browser's popup result
 * is never trusted on its own: value is released only on an approved requery
 * whose amount matches what the server expected.
 */
export async function requeryTransaction(txnRef: string, expectedAmountKobo: number): Promise<RequeryOutcome> {
  const cfg = interswitchConfig();
  const url = new URL('/collections/api/v1/gettransaction.json', cfg.requeryBase);
  url.searchParams.set('merchantcode', cfg.merchantCode);
  url.searchParams.set('transactionreference', txnRef);
  url.searchParams.set('amount', String(expectedAmountKobo));

  const res = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`Payment status check failed (HTTP ${res.status}). Please try again shortly.`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const responseCode = String(data.ResponseCode ?? '');

  // 09 = in progress, S0 = timeout awaiting final status: both mean "not yet known".
  if (responseCode === '09' || responseCode === 'S0') {
    return { state: 'pending', responseCode };
  }

  if (responseCode === '00') {
    const amountKobo = Number(data.Amount);
    if (!Number.isSafeInteger(amountKobo) || amountKobo !== expectedAmountKobo) {
      // Approved but for a different amount: do not give value.
      return { state: 'failed', responseCode: 'AMOUNT_MISMATCH' };
    }
    return {
      state: 'approved',
      paymentReference: String(data.PaymentReference ?? ''),
      amountKobo,
    };
  }

  return { state: 'failed', responseCode };
}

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
