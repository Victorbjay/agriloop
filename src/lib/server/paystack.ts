import 'server-only';
import { createHmac, timingSafeEqual } from 'crypto';
import { requireEnv } from './env';

/**
 * Paystack, server only. Amounts are always integer kobo.
 * A live key is refused unless PAYSTACK_ALLOW_LIVE=true, so a preview or a
 * laptop cannot take real money by accident.
 */
// A local stand-in for end-to-end runs. Ignored in production.
const stub = process.env.NODE_ENV !== 'production' ? process.env.PAYSTACK_STUB_URL : undefined;
const API = stub ?? 'https://api.paystack.co';
const CHECKOUT_PREFIX = stub ? `${stub}/pay/` : 'https://checkout.paystack.com/';

function secretKey(): string {
  // Pasted values often carry spaces or quotes.
  const key = requireEnv('PAYSTACK_SECRET_KEY').trim().replace(/^["']|["']$/g, '');
  if (key.startsWith('sk_test_')) return key;
  if (key.startsWith('sk_live_') && process.env.PAYSTACK_ALLOW_LIVE === 'true') return key;
  // Name the kind of value found, never the value.
  const found = key.startsWith('pk_') ? 'a public key' : key.startsWith('sk_live_') ? 'a live key' : 'something else';
  throw new Error(`PAYSTACK_SECRET_KEY must be the test secret key (sk_test_...), but it holds ${found}.`);
}

async function call<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${secretKey()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  const answer = (await response.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (!response.ok || !answer.status || answer.data === undefined) {
    throw new Error(`Paystack request failed: ${answer.message ?? `HTTP ${response.status}`}`);
  }
  return answer.data;
}

/** Start a transaction and return the Paystack page where the buyer pays. */
export async function initializeTransaction(input: {
  reference: string;
  amountKobo: number;
  email: string;
  callbackUrl: string;
}): Promise<string> {
  const data = await call<{ authorization_url: string }>('/transaction/initialize', {
    reference: input.reference,
    amount: input.amountKobo,
    currency: 'NGN',
    email: input.email,
    callback_url: input.callbackUrl,
  });
  if (!data.authorization_url?.startsWith(CHECKOUT_PREFIX)) {
    throw new Error('Paystack returned an unexpected checkout address.');
  }
  return data.authorization_url;
}

export type Verification =
  | { state: 'paid'; amountKobo: number; currency: string; providerId: string }
  | { state: 'pending' }
  | { state: 'failed' };

/** Ask Paystack what happened. Never trust the browser or a webhook body for this. */
export async function verifyTransaction(reference: string): Promise<Verification> {
  const data = await call<{ id: number; status: string; reference: string; amount: number; currency: string }>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );
  if (data.reference !== reference) throw new Error('Paystack returned a different transaction.');
  if (data.status === 'success') {
    return { state: 'paid', amountKobo: data.amount, currency: data.currency, providerId: String(data.id) };
  }
  // "abandoned" is not final: the buyer can still pay on the same page.
  if (data.status === 'failed' || data.status === 'reversed') return { state: 'failed' };
  return { state: 'pending' };
}

export async function createRefund(input: { reference: string; amountKobo: number; note: string }): Promise<void> {
  await call('/refund', { transaction: input.reference, amount: input.amountKobo, merchant_note: input.note });
}

/** x-paystack-signature is the HMAC-SHA512 of the raw request body, keyed with the secret key. */
export function isValidWebhookSignature(rawBody: string, signature: string | null): boolean {
  if (!signature || !/^[0-9a-f]{128}$/i.test(signature)) return false;
  const expected = createHmac('sha512', secretKey()).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
