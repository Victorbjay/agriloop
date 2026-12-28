'use server';

import { headers } from 'next/headers';
import { randomBytes } from 'crypto';
import { requireCaller } from '@/lib/server/auth';
import { adminDb } from '@/lib/server/firebase-admin';
import { checkoutHash, interswitchConfig, requeryTransaction } from '@/lib/server/interswitch';

export interface CartLineInput {
  listingId: string;
  quantityKg: number;
}

const MAX_LINES = 25;

/** A checkout line as stored in checkouts/{txnRef}. */
interface StoredLine {
  listingId: string;
  quantityKg: number;
  pricePerKg: number;
  lineTotal: number;
  sellerId: string;
  sellerName: string;
  wasteType: string;
  wasteTypeLabel: string;
  condition: string;
  moqKg: number;
  qualityGrade: string;
  availableFrom: string;
  availableUntil: string | null;
  images: string[];
  locationAddress: string;
  locationLatitude: number;
  locationLongitude: number;
}

interface CheckoutRecord {
  txnRef: string;
  buyerId: string;
  buyerName: string;
  lines: StoredLine[];
  amountKobo: number;
  totalNaira: number;
  status: 'pending' | 'paid' | 'failed';
  orderCount?: number;
  responseCode?: string;
}

function requestOrigin(hdrs: Headers): string {
  const host = hdrs.get('x-forwarded-host') ?? hdrs.get('host');
  if (!host) throw new Error('Could not determine the site address for payment redirect.');
  const proto = hdrs.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/**
 * Build a checkout. Prices, minimum order size and availability are read from
 * Firestore here: the client's cart is only a list of listing IDs and quantities.
 */
export async function createCheckoutAction(input: { idToken: string; items: CartLineInput[] }) {
  const caller = await requireCaller(input.idToken);

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('Your cart is empty.');
  }
  if (input.items.length > MAX_LINES) {
    throw new Error(`A checkout can contain at most ${MAX_LINES} items.`);
  }

  const db = adminDb();
  const lines: Array<Record<string, unknown>> = [];
  let totalNaira = 0;

  for (const item of input.items) {
    const quantity = Number(item.quantityKg);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000) {
      throw new Error('Quantities must be positive numbers of kilograms.');
    }

    const snap = await db.collection('listings').doc(String(item.listingId)).get();
    if (!snap.exists) throw new Error('One of the listings in your cart no longer exists.');
    const listing = snap.data() as Record<string, unknown>;

    if (listing.status !== 'active') throw new Error(`${listing.wasteTypeLabel} is no longer available.`);
    if (listing.sellerId === caller.uid) throw new Error('You cannot buy your own listing.');
    if (quantity < Number(listing.moqKg ?? 0)) {
      throw new Error(`${listing.wasteTypeLabel} has a minimum order of ${listing.moqKg}kg.`);
    }
    if (quantity > Number(listing.quantityKg ?? 0)) {
      throw new Error(`Only ${listing.quantityKg}kg of ${listing.wasteTypeLabel} is available.`);
    }

    const pricePerKg = Number(listing.pricePerKg);
    if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
      throw new Error(`${listing.wasteTypeLabel} has an invalid price.`);
    }

    const lineTotal = Math.round(pricePerKg * quantity * 100) / 100;
    totalNaira += lineTotal;

    lines.push({
      listingId: snap.id,
      quantityKg: quantity,
      pricePerKg,
      lineTotal,
      sellerId: listing.sellerId,
      sellerName: listing.sellerName ?? '',
      wasteType: listing.wasteType ?? '',
      wasteTypeLabel: listing.wasteTypeLabel ?? '',
      condition: listing.condition ?? '',
      moqKg: Number(listing.moqKg ?? 0),
      qualityGrade: listing.qualityGrade ?? '',
      availableFrom: listing.availableFrom ?? '',
      availableUntil: listing.availableUntil ?? null,
      images: Array.isArray(listing.images) ? listing.images.slice(0, 5) : [],
      locationAddress: listing.locationAddress ?? '',
      locationLatitude: Number(listing.locationLatitude ?? 0),
      locationLongitude: Number(listing.locationLongitude ?? 0),
    });
  }

  const amountKobo = Math.round(totalNaira * 100);
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new Error('Checkout total is invalid.');
  }

  const buyerSnap = await db.collection('users').doc(caller.uid).get();
  const buyer = (buyerSnap.data() ?? {}) as { firstName?: string; lastName?: string };
  const buyerName = `${buyer.firstName ?? ''} ${buyer.lastName ?? ''}`.trim() || caller.email.split('@')[0];

  const cfg = interswitchConfig();
  const txnRef = `AGR${Date.now()}${randomBytes(4).toString('hex').toUpperCase()}`;
  const redirectUrl = `${requestOrigin(await headers())}/payment/callback`;

  const now = new Date().toISOString();
  await db.collection('checkouts').doc(txnRef).set({
    txnRef,
    buyerId: caller.uid,
    buyerName,
    lines,
    amountKobo,
    totalNaira: Math.round(totalNaira * 100) / 100,
    status: 'pending',
    createdAt: now,
  });

  return {
    merchant_code: cfg.merchantCode,
    pay_item_id: cfg.payItemId,
    pay_item_name: 'AgriLoop bulk procurement',
    txn_ref: txnRef,
    amount: amountKobo,
    currency: '566',
    hash: checkoutHash({
      txnRef,
      merchantCode: cfg.merchantCode,
      payItemId: cfg.payItemId,
      amountKobo,
      redirectUrl,
      hashKey: cfg.hashKey,
    }),
    cust_email: caller.email,
    cust_name: buyerName,
    site_redirect_url: redirectUrl,
    mode: cfg.mode,
  };
}

export type ConfirmResult =
  | { status: 'paid'; orderCount: number; totalNaira: number }
  | { status: 'pending' }
  | { status: 'failed'; message: string };

/**
 * Confirm a checkout after the gateway popup closes. The popup's own result is
 * ignored. The server requeries Interswitch, checks the amount, and only then
 * creates the orders. Safe to call twice: once paid, the same orders are returned.
 */
export async function confirmCheckoutAction(input: { idToken: string; txnRef: string }): Promise<ConfirmResult> {
  const caller = await requireCaller(input.idToken);
  const txnRef = String(input.txnRef ?? '');
  if (!/^AGR\d+[0-9A-F]{8}$/.test(txnRef)) {
    throw new Error('Unknown checkout reference.');
  }

  const db = adminDb();
  const checkoutRef = db.collection('checkouts').doc(txnRef);
  const checkoutSnap = await checkoutRef.get();
  if (!checkoutSnap.exists) throw new Error('Unknown checkout reference.');
  const checkout = checkoutSnap.data() as CheckoutRecord;
  if (checkout.buyerId !== caller.uid) throw new Error('Unknown checkout reference.');

  if (checkout.status === 'paid') {
    return { status: 'paid', orderCount: checkout.orderCount ?? 0, totalNaira: checkout.totalNaira };
  }
  if (checkout.status !== 'pending') {
    return { status: 'failed', message: 'This checkout is no longer open.' };
  }

  const outcome = await requeryTransaction(txnRef, checkout.amountKobo);

  if (outcome.state === 'pending') {
    return { status: 'pending' };
  }
  if (outcome.state === 'failed') {
    await checkoutRef.update({ status: 'failed', responseCode: outcome.responseCode, updatedAt: new Date().toISOString() });
    return { status: 'failed', message: 'The payment was not approved. You have not been charged for this order.' };
  }

  // Approved and amount-matched. Write everything in one transaction so a
  // retry cannot create orders twice.
  const now = new Date().toISOString();
  const result = await db.runTransaction(async (tx) => {
    const fresh = await tx.get(checkoutRef);
    const data = fresh.data() as CheckoutRecord;
    if (data.status === 'paid') {
      return { orderCount: data.orderCount ?? 0, totalNaira: data.totalNaira };
    }

    const sellerPhones = new Map<string, string>();
    for (const line of data.lines) {
      if (!sellerPhones.has(line.sellerId)) {
        const phoneSnap = await tx.get(db.collection('users').doc(line.sellerId).collection('private').doc('profile'));
        sellerPhones.set(line.sellerId, (phoneSnap.data()?.phone as string) ?? '');
      }
    }

    data.lines.forEach((line, index) => {
      const orderId = `ORD-${txnRef}-${index}`;
      tx.set(db.collection('orders').doc(orderId), {
        id: orderId,
        listingId: line.listingId,
        listingSnapshotId: line.listingId,
        listingSnapshotWasteType: line.wasteType,
        listingSnapshotWasteTypeLabel: line.wasteTypeLabel,
        listingSnapshotCondition: line.condition,
        listingSnapshotPricePerKg: line.pricePerKg,
        listingSnapshotMoqKg: line.moqKg,
        listingSnapshotQualityGrade: line.qualityGrade,
        listingSnapshotAvailableFrom: line.availableFrom,
        listingSnapshotAvailableUntil: line.availableUntil,
        listingSnapshotImages: line.images,
        buyerId: data.buyerId,
        buyerName: data.buyerName,
        sellerId: line.sellerId,
        sellerName: line.sellerName,
        quantityKg: line.quantityKg,
        pricePerKg: line.pricePerKg,
        totalAmount: line.lineTotal,
        deliveryMethod: 'self_pickup',
        status: 'payment_held',
        interswitchRef: outcome.paymentReference,
        transactionRef: txnRef,
        paymentPaidAt: now,
        paymentVerifiedAt: now,
        timelineOrderedAt: now,
        timelinePaidAt: now,
        pickupLocationAddress: line.locationAddress,
        pickupLocationLatitude: line.locationLatitude,
        pickupLocationLongitude: line.locationLongitude,
        pickupLocationContactPhone: sellerPhones.get(line.sellerId) ?? '',
        createdAt: now,
        updatedAt: now,
      });
    });

    tx.update(checkoutRef, {
      status: 'paid',
      paymentReference: outcome.paymentReference,
      paidAmountKobo: outcome.amountKobo,
      orderCount: data.lines.length,
      paidAt: now,
      updatedAt: now,
    });
    return { orderCount: data.lines.length, totalNaira: data.totalNaira };
  });

  return { status: 'paid', orderCount: result.orderCount, totalNaira: result.totalNaira };
}
