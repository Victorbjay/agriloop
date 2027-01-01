import 'server-only';
import { adminDb } from './firebase-admin';
import { verifyTransaction } from './paystack';
import { sendRefund } from './refunds';

export const REFERENCE_PATTERN = /^AGR\d+[0-9A-F]{8}$/;

/** A checkout line as stored in checkouts/{txnRef}. Prices are fixed at checkout. */
export interface StoredLine {
  listingId: string;
  quantityKg: number;
  pricePerKg: number;
  lineKobo: number;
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

export interface CheckoutRecord {
  txnRef: string;
  buyerId: string;
  buyerName: string;
  lines: StoredLine[];
  amountKobo: number;
  status: 'pending' | 'paid' | 'failed';
  orderCount?: number;
  refundKobo?: number;
}

export type Settlement =
  | { status: 'paid'; orderCount: number; totalNaira: number; refundNaira: number }
  | { status: 'pending' }
  | { status: 'failed'; message: string };

const paid = (c: CheckoutRecord): Settlement => ({
  status: 'paid',
  orderCount: c.orderCount ?? 0,
  totalNaira: c.amountKobo / 100,
  refundNaira: (c.refundKobo ?? 0) / 100,
});

/**
 * Turn a paid checkout into orders. Called by the buyer's return from Paystack
 * and by the webhook, in any order and any number of times.
 */
export async function settleCheckout(txnRef: string): Promise<Settlement> {
  const db = adminDb();
  const checkoutRef = db.collection('checkouts').doc(txnRef);
  const snap = await checkoutRef.get();
  if (!snap.exists) throw new Error('Unknown checkout reference.');
  const checkout = snap.data() as CheckoutRecord;

  if (checkout.status === 'paid') {
    // A refund recorded by an earlier run may not have been sent yet.
    if (checkout.refundKobo) await sendRefund(txnRef);
    return paid(checkout);
  }

  const outcome = await verifyTransaction(txnRef);
  if (outcome.state === 'pending') return { status: 'pending' };
  if (outcome.state === 'failed') {
    return { status: 'failed', message: 'The payment was not approved, so no order was made.' };
  }

  const now = new Date().toISOString();
  const wrongAmount = outcome.currency !== 'NGN' || outcome.amountKobo !== checkout.amountKobo;

  const result = await db.runTransaction(async (tx) => {
    const data = (await tx.get(checkoutRef)).data() as CheckoutRecord;
    if (data.status === 'paid') return data;

    // Firestore transactions need every read before the first write.
    const listings = new Map<string, Record<string, unknown> | undefined>();
    const phones = new Map<string, string>();
    for (const line of data.lines) {
      const listing = await tx.get(db.collection('listings').doc(line.listingId));
      listings.set(line.listingId, listing.data());
      const profile = await tx.get(db.collection('users').doc(line.sellerId).collection('private').doc('profile'));
      phones.set(line.sellerId, (profile.data()?.phone as string) ?? '');
    }

    let orderCount = 0;
    let fulfilledKobo = 0;

    data.lines.forEach((line, index) => {
      const listing = listings.get(line.listingId);
      const stock = Number(listing?.quantityKg ?? 0);
      // Someone else may have bought the stock while this buyer was paying.
      if (wrongAmount || !listing || listing.status !== 'active' || stock < line.quantityKg) return;

      const left = stock - line.quantityKg;
      tx.update(db.collection('listings').doc(line.listingId), {
        quantityKg: left,
        status: left < line.moqKg || left <= 0 ? 'sold' : 'active',
        updatedAt: now,
      });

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
        totalAmount: line.lineKobo / 100,
        deliveryMethod: 'self_pickup',
        status: 'payment_held',
        paymentRef: outcome.providerId,
        transactionRef: txnRef,
        paymentPaidAt: now,
        paymentVerifiedAt: now,
        timelineOrderedAt: now,
        timelinePaidAt: now,
        pickupLocationAddress: line.locationAddress,
        pickupLocationLatitude: line.locationLatitude,
        pickupLocationLongitude: line.locationLongitude,
        pickupLocationContactPhone: phones.get(line.sellerId) ?? '',
        createdAt: now,
        updatedAt: now,
      });
      orderCount += 1;
      fulfilledKobo += line.lineKobo;
    });

    // Whatever was paid but could not be turned into an order goes back.
    const refundKobo = outcome.amountKobo - fulfilledKobo;
    if (refundKobo > 0) {
      tx.set(db.collection('refunds').doc(txnRef), {
        txnRef,
        buyerId: data.buyerId,
        amountKobo: refundKobo,
        reason: wrongAmount ? 'amount_mismatch' : 'out_of_stock',
        status: 'due',
        createdAt: now,
        updatedAt: now,
      });
    }

    const update = { status: 'paid' as const, orderCount, refundKobo, paymentRef: outcome.providerId, paidAt: now, updatedAt: now };
    tx.update(checkoutRef, update);
    return { ...data, ...update };
  });

  if (result.refundKobo) await sendRefund(txnRef);
  return paid(result);
}
