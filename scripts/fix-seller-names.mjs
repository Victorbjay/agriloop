// Replace public seller names that were taken from email addresses.
// Dry run by default.
//
//   node scripts/fix-seller-names.mjs --project=<projectId>            (preview)
//   node scripts/fix-seller-names.mjs --project=<projectId> --apply    (write)
import { existsSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const apply = process.argv.includes('--apply');
const projectId = process.argv.find((a) => a.startsWith('--project='))?.slice('--project='.length);
const key = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
if (!projectId || !key) {
  console.error('Give --project=<projectId> and set FIREBASE_SERVICE_ACCOUNT_KEY.');
  process.exit(1);
}
const account = JSON.parse(key);
if (account.project_id !== projectId) {
  console.error(`The service account belongs to "${account.project_id}", not "${projectId}".`);
  process.exit(1);
}
initializeApp({ credential: cert(account), projectId });
const db = getFirestore();

const prefix = (email) => (email ?? '').split('@')[0].toLowerCase();
let changed = 0;

for (const listing of (await db.collection('listings').get()).docs) {
  const { sellerId, sellerName } = listing.data();
  if (!sellerId || !sellerName) continue;
  const user = await getAuth().getUser(sellerId).catch(() => null);
  if (!user?.email || sellerName.toLowerCase() !== prefix(user.email)) continue;

  const profile = (await db.doc(`users/${sellerId}`).get()).data() ?? {};
  const name =
    profile.businessName || [profile.firstName, profile.lastName].filter(Boolean).join(' ') || 'AgriLoop seller';
  console.log(`${listing.id}: "${sellerName}" -> "${name}"`);
  if (apply) await listing.ref.update({ sellerName: name });
  changed++;
}

console.log(`${changed} listing(s) ${apply ? 'updated' : 'would change (dry run, nothing written)'}.`);
