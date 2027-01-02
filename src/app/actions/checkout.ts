'use server';

import { headers } from 'next/headers';
import { randomBytes } from 'crypto';
import { requireCaller } from '@/lib/server/auth';
import { isProduction } from '@/lib/server/env';
import { respond, UserError } from '@/lib/server/errors';
import { adminDb } from '@/lib/server/firebase-admin';
import { cancelOrder } from '@/lib/server/orders';
import { initializeTransaction } from '@/lib/server/paystack';
import {
  REFERENCE_PATTERN,
  settleCheckout,
  type CheckoutRecord,
  type Settlement,
  type StoredLine,
} from '@/lib/server/settlement';

export interface CartLineInput {
  listingId: string;
  quantityKg: number;
}

const MAX_LINES = 25;

export type CheckoutResult = Settlement;

/** Where Paystack sends the buyer back to. Fixed by APP_URL in production. */
async function appUrl(): Promise<string> {
  const configured = process.env.APP_URL?.trim().replace(/\/$/, '');
  if (configured) return configured;
  if (isProduction()) throw new Error('Missing required environment variable: APP_URL');
  const host = (await headers()).get('host');
  if (!host) throw new UserError('Could not determine the site address.');
  return `http://${host}`;
}

/**
 * Build a checkout and return the Paystack payment page. Prices, minimum order
 * and stock are read from Firestore: the client sends only IDs and quantities.
 */
export async function createCheckoutAction(input: { idToken: string; items: CartLineInput[] }) {
  return respond(() => createCheckout(input));
}

async function createCheckout(input: { idToken: string; items: CartLineInput[] }) {
  const caller = await requireCaller(input.idToken);

  if (!Array.isArray(input.items) || input.items.length === 0) throw new UserError('Your cart is empty.');
  if (input.items.length > MAX_LINES) throw new UserError(`A checkout can contain at most ${MAX_LINES} items.`);
  if (new Set(input.items.map((i) => String(i.listingId))).size !== input.items.length) {
    throw new UserError('Your cart lists the same item twice. Remove one and try again.');
  }

  const db = adminDb();
  const lines: StoredLine[] = [];

  for (const item of input.items) {
    const quantity = Number(item.quantityKg);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
      throw new UserError('Quantities must be positive numbers of kilograms.');
    }

    const snap = await db.collection('listings').doc(String(item.listingId)).get();
    if (!snap.exists) throw new UserError('One of the listings in your cart no longer exists.');
    const listing = snap.data() as Record<string, unknown>;

    if (listing.status !== 'active') throw new UserError(`${listing.wasteTypeLabel} is no longer available.`);
    if (listing.sellerId === caller.uid) throw new UserError('You cannot buy your own listing.');
    if (quantity < Number(listing.moqKg ?? 0)) {
      throw new UserError(`${listing.wasteTypeLabel} has a minimum order of ${listing.moqKg}kg.`);
    }
    if (quantity > Number(listing.quantityKg ?? 0)) {
      throw new UserError(`Only ${listing.quantityKg}kg of ${listing.wasteTypeLabel} is available.`);
    }

    const pricePerKg = Number(listing.pricePerKg);
    if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
      throw new UserError(`${listing.wasteTypeLabel} has an invalid price.`);
    }

    lines.push({
      listingId: snap.id,
      quantityKg: quantity,
      pricePerKg,
      lineKobo: Math.round(pricePerKg * quantity * 100),
      sellerId: String(listing.sellerId),
      sellerName: String(listing.sellerName ?? ''),
      wasteType: String(listing.wasteType ?? ''),
      wasteTypeLabel: String(listing.wasteTypeLabel ?? ''),
      condition: String(listing.condition ?? ''),
      moqKg: Number(listing.moqKg ?? 0),
      qualityGrade: String(listing.qualityGrade ?? ''),
      availableFrom: String(listing.availableFrom ?? ''),
      availableUntil: (listing.availableUntil as string | undefined) ?? null,
      images: (Array.isArray(listing.images) ? (listing.images as string[]) : [])
        .filter((url) => url.startsWith('https://'))
        .slice(0, 1),
      locationAddress: String(listing.locationAddress ?? ''),
      locationLatitude: Number(listing.locationLatitude ?? 0),
      locationLongitude: Number(listing.locationLongitude ?? 0),
    });
  }

  const amountKobo = lines.reduce((sum, line) => sum + line.lineKobo, 0);
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) throw new UserError('Checkout total is invalid.');

  const buyer = ((await db.collection('users').doc(caller.uid).get()).data() ?? {}) as {
    firstName?: string;
    lastName?: string;
  };
  const buyerName = `${buyer.firstName ?? ''} ${buyer.lastName ?? ''}`.trim() || caller.email.split('@')[0];
  const txnRef = `AGR${Date.now()}${randomBytes(4).toString('hex').toUpperCase()}`;

  const record: CheckoutRecord & { createdAt: string } = {
    txnRef,
    buyerId: caller.uid,
    buyerName,
    lines,
    amountKobo,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  await db.collection('checkouts').doc(txnRef).set(record);

  const url = await initializeTransaction({
    reference: txnRef,
    amountKobo,
    email: caller.email,
    callbackUrl: `${await appUrl()}/payment/callback`,
  });
  return { url, txnRef };
}

/** Called when the buyer returns from Paystack. The webhook does the same work. */
export async function confirmCheckoutAction(input: { idToken: string; txnRef: string }) {
  return respond(() => confirmCheckout(input));
}

async function confirmCheckout(input: { idToken: string; txnRef: string }): Promise<Settlement> {
  const caller = await requireCaller(input.idToken);
  const txnRef = String(input.txnRef ?? '');
  if (!REFERENCE_PATTERN.test(txnRef)) throw new UserError('Unknown checkout reference.');

  const checkout = (await adminDb().collection('checkouts').doc(txnRef).get()).data();
  if (!checkout || checkout.buyerId !== caller.uid) throw new UserError('Unknown checkout reference.');

  return settleCheckout(txnRef);
}

export async function cancelOrderAction(input: { idToken: string; orderId: string }) {
  return respond(async () => {
    const caller = await requireCaller(input.idToken);
    await cancelOrder(String(input.orderId ?? ''), caller.uid);
  });
}
