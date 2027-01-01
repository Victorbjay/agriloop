import 'server-only';
import { adminDb } from './firebase-admin';
import { UserError } from '@/lib/server/errors';
import { sendRefund } from './refunds';

/**
 * Cancel a paid order: put the stock back and refund the buyer. This runs on
 * the server only, so an order can never be cancelled without its refund.
 */
export async function cancelOrder(orderId: string, callerId: string): Promise<void> {
  const db = adminDb();
  const orderRef = db.collection('orders').doc(orderId);
  const refundId = `order-${orderId}`;

  await db.runTransaction(async (tx) => {
    const order = (await tx.get(orderRef)).data();
    if (!order || (order.buyerId !== callerId && order.sellerId !== callerId)) {
      throw new UserError('We could not find that order.');
    }
    const isSeller = order.sellerId === callerId;
    const allowed = order.status === 'payment_held' || (isSeller && order.status === 'seller_confirmed');
    if (!allowed) throw new UserError('This order can no longer be cancelled.');

    const listingRef = db.collection('listings').doc(order.listingId);
    const listing = (await tx.get(listingRef)).data();
    const now = new Date().toISOString();

    if (listing) {
      const left = Number(listing.quantityKg ?? 0) + Number(order.quantityKg);
      tx.update(listingRef, {
        quantityKg: left,
        status: listing.status === 'sold' ? 'active' : listing.status,
        updatedAt: now,
      });
    }
    tx.update(orderRef, { status: 'cancelled', timelineCancelledAt: now, updatedAt: now });
    tx.set(db.collection('refunds').doc(refundId), {
      txnRef: order.transactionRef,
      orderId,
      buyerId: order.buyerId,
      amountKobo: Math.round(Number(order.totalAmount) * 100),
      reason: isSeller ? 'cancelled_by_seller' : 'cancelled_by_buyer',
      status: 'due',
      createdAt: now,
      updatedAt: now,
    });
  });

  await sendRefund(refundId);
}
