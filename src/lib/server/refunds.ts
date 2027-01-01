import 'server-only';
import { adminDb } from './firebase-admin';
import { createRefund } from './paystack';

/**
 * Refunds are recorded in refunds/{id} inside the same transaction that decides
 * they are owed, then sent here. A record is claimed before sending so it can
 * never be sent twice. One that fails is left as "needs_attention" for a person
 * to check in the Paystack dashboard, because a lost answer may mean it was made.
 */
export async function sendRefund(refundId: string): Promise<void> {
  const db = adminDb();
  const ref = db.collection('refunds').doc(refundId);

  const claimed = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.data()?.status !== 'due') return null;
    tx.update(ref, { status: 'sending', updatedAt: new Date().toISOString() });
    return snap.data() as { txnRef: string; amountKobo: number };
  });
  if (!claimed) return;

  try {
    await createRefund({ reference: claimed.txnRef, amountKobo: claimed.amountKobo, note: refundId });
    await ref.update({ status: 'sent', updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error(`Refund ${refundId} needs attention:`, error instanceof Error ? error.message : error);
    await ref.update({ status: 'needs_attention', updatedAt: new Date().toISOString() });
  }
}
