// What needs a person: sellers to pay, refunds that did not go through, disputes.
// Read only. Usage: npm run ops:report -- --project=<projectId>
// Needs FIREBASE_SERVICE_ACCOUNT_KEY (read from .env.local or .env).
import { existsSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const projectId = process.argv.find((a) => a.startsWith('--project='))?.slice('--project='.length);
const key = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
if (!projectId || !key) {
  console.error('Give --project=<projectId> and set FIREBASE_SERVICE_ACCOUNT_KEY.');
  process.exit(1);
}
initializeApp({ credential: cert(JSON.parse(key)), projectId });
const db = getFirestore();

const rows = async (collection, field, values) =>
  (await db.collection(collection).where(field, 'in', values).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

// An order is owed to its seller once completed, until you set paidOutAt on it.
const payouts = (await rows('orders', 'status', ['completed'])).filter((o) => !o.paidOutAt);
console.log(`\nSellers to pay (${payouts.length}). After paying, set paidOutAt on the order.`);
console.table(payouts.map((o) => ({ order: o.id, seller: o.sellerName, sellerId: o.sellerId, naira: o.totalAmount })));

// "due" or "sending" left behind means the server stopped part way.
const refunds = await rows('refunds', 'status', ['needs_attention', 'due', 'sending']);
console.log(`\nRefunds to check in the Paystack dashboard (${refunds.length})`);
console.table(refunds.map((r) => ({ refund: r.id, status: r.status, naira: r.amountKobo / 100, reference: r.txnRef })));

const disputes = await rows('orders', 'status', ['disputed']);
console.log(`\nOpen disputes (${disputes.length})`);
console.table(disputes.map((o) => ({ order: o.id, buyer: o.buyerName, seller: o.sellerName, naira: o.totalAmount })));
