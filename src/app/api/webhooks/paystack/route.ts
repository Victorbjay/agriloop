import { adminDb } from '@/lib/server/firebase-admin';
import { isValidWebhookSignature } from '@/lib/server/paystack';
import { REFERENCE_PATTERN, settleCheckout } from '@/lib/server/settlement';

export const runtime = 'nodejs';

/**
 * Paystack calls this when a payment succeeds, so orders are made even if the
 * buyer closes the tab. A non-200 answer makes Paystack try again.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!isValidWebhookSignature(raw, request.headers.get('x-paystack-signature'))) {
    return new Response('Invalid signature', { status: 401 });
  }

  const event = JSON.parse(raw) as { event?: string; data?: { reference?: string } };
  const reference = event.data?.reference ?? '';

  // Anything else, including references from other apps on the same account, is acknowledged and ignored.
  if (event.event !== 'charge.success' || !REFERENCE_PATTERN.test(reference)) {
    return new Response('Ignored', { status: 200 });
  }
  if (!(await adminDb().collection('checkouts').doc(reference).get()).exists) {
    return new Response('Ignored', { status: 200 });
  }

  const result = await settleCheckout(reference);
  return new Response(result.status, { status: result.status === 'pending' ? 503 : 200 });
}
