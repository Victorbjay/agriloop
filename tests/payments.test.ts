// Money paths against the Firestore emulator and a fake Paystack. Run with: npm run test:payments
import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { POST as webhook } from '@/app/api/webhooks/paystack/route';
import { adminDb } from '@/lib/server/firebase-admin';
import { cancelOrder } from '@/lib/server/orders';
import { isValidWebhookSignature } from '@/lib/server/paystack';
import { settleCheckout } from '@/lib/server/settlement';

const KEY = 'sk_test_fake';
const REF = 'AGR1700000000000ABCDEF12';
process.env.PAYSTACK_SECRET_KEY = KEY;
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = 'agriloop-payments-test';
delete process.env.FIREBASE_SERVICE_ACCOUNT_KEY;

let paystack: { status: string; amount: number; currency: string; refundFails: boolean };
let refunds: { transaction: string; amount: number }[];

vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
  if (url.includes('/transaction/verify/')) {
    return Response.json({ status: true, data: { id: 99, reference: REF, ...paystack } });
  }
  if (url.endsWith('/refund')) {
    if (paystack.refundFails) return Response.json({ status: false, message: 'no' }, { status: 400 });
    refunds.push(JSON.parse(String(init?.body)));
    return Response.json({ status: true, data: {} });
  }
  throw new Error(`Unexpected call to ${url}`);
});

const db = () => adminDb();
const doc = async (path: string) => (await db().doc(path).get()).data();
const orders = async () => (await db().collection('orders').get()).docs.map((d) => d.data());

const line = (listingId: string, quantityKg: number) => ({
  listingId, quantityKg, pricePerKg: 100, lineKobo: quantityKg * 100 * 100,
  sellerId: 'seller1', sellerName: 'Sam', wasteType: 'rice_husk', wasteTypeLabel: 'Rice husk',
  condition: 'dried', moqKg: 50, qualityGrade: 'standard', availableFrom: '', availableUntil: null,
  images: [], locationAddress: 'Ogun', locationLatitude: 0, locationLongitude: 0,
});

beforeEach(async () => {
  paystack = { status: 'success', amount: 1_000_000, currency: 'NGN', refundFails: false };
  refunds = [];
  for (const name of ['listings', 'orders', 'checkouts', 'refunds']) {
    await db().recursiveDelete(db().collection(name));
  }
  await db().doc('listings/L1').set({ sellerId: 'seller1', status: 'active', quantityKg: 500, moqKg: 50 });
  await db().doc(`checkouts/${REF}`).set({
    txnRef: REF, buyerId: 'buyer1', buyerName: 'Bola', lines: [line('L1', 100)], amountKobo: 1_000_000, status: 'pending',
  });
});

describe('settlement', () => {
  test('a confirmed payment makes one order and takes the stock', async () => {
    await expect(settleCheckout(REF)).resolves.toMatchObject({ status: 'paid', orderCount: 1, refundNaira: 0 });
    expect(await orders()).toHaveLength(1);
    expect((await doc('listings/L1'))?.quantityKg).toBe(400);
  });

  test('running many times at once never duplicates orders or takes stock twice', async () => {
    await Promise.all([settleCheckout(REF), settleCheckout(REF), settleCheckout(REF)]);
    await settleCheckout(REF);
    expect(await orders()).toHaveLength(1);
    expect((await doc('listings/L1'))?.quantityKg).toBe(400);
  });

  test('an unfinished payment makes nothing', async () => {
    paystack.status = 'abandoned';
    await expect(settleCheckout(REF)).resolves.toEqual({ status: 'pending' });
    expect(await orders()).toHaveLength(0);
  });

  test('a wrong amount makes no order and refunds what was paid', async () => {
    paystack.amount = 100;
    await expect(settleCheckout(REF)).resolves.toMatchObject({ orderCount: 0 });
    expect(await orders()).toHaveLength(0);
    expect(refunds).toEqual([expect.objectContaining({ transaction: REF, amount: 100 })]);
  });

  test('stock sold to someone else is refunded, not oversold', async () => {
    await db().doc('listings/L1').update({ quantityKg: 60 });
    await expect(settleCheckout(REF)).resolves.toMatchObject({ orderCount: 0, refundNaira: 10_000 });
    expect((await doc('listings/L1'))?.quantityKg).toBe(60);
    await settleCheckout(REF);
    expect(refunds).toHaveLength(1);
  });
});

describe('cancelling', () => {
  const orderId = `ORD-${REF}-0`;
  beforeEach(async () => { await settleCheckout(REF); });

  test('refunds the buyer once and returns the stock', async () => {
    await cancelOrder(orderId, 'buyer1');
    await expect(cancelOrder(orderId, 'buyer1')).rejects.toThrow('no longer be cancelled');
    expect(refunds).toEqual([expect.objectContaining({ amount: 1_000_000 })]);
    expect((await doc('listings/L1'))?.quantityKg).toBe(500);
  });

  test('is refused to a stranger', async () => {
    await expect(cancelOrder(orderId, 'someone')).rejects.toThrow('could not find');
  });

  test('is refused to the buyer once the seller has confirmed', async () => {
    await db().doc(`orders/${orderId}`).update({ status: 'seller_confirmed' });
    await expect(cancelOrder(orderId, 'buyer1')).rejects.toThrow('no longer be cancelled');
  });

  test('flags a refund that Paystack did not accept, and does not resend it', async () => {
    paystack.refundFails = true;
    await cancelOrder(orderId, 'seller1');
    expect((await doc(`refunds/order-${orderId}`))?.status).toBe('needs_attention');
  });
});

describe('webhook', () => {
  const body = JSON.stringify({ event: 'charge.success', data: { reference: REF } });
  const sign = (text: string) => createHmac('sha512', KEY).update(text).digest('hex');
  const post = (signature: string) =>
    webhook(new Request('http://test/api/webhooks/paystack', { method: 'POST', body, headers: { 'x-paystack-signature': signature } }));

  test('rejects a forged signature', async () => {
    expect(isValidWebhookSignature(body, sign(`${body} `))).toBe(false);
    expect((await post('0'.repeat(128))).status).toBe(401);
    expect(await orders()).toHaveLength(0);
  });

  test('makes the order when signed, even if the buyer never returns', async () => {
    expect((await post(sign(body))).status).toBe(200);
    expect((await post(sign(body))).status).toBe(200);
    expect(await orders()).toHaveLength(1);
  });
});
