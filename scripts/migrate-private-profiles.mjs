// Command line wrapper. Dry run by default; writes only with --apply.
//
//   npm run migrate:profiles -- --project=<projectId>            (preview)
//   npm run migrate:profiles -- --project=<projectId> --apply    (write)
//
// Needs FIREBASE_SERVICE_ACCOUNT_KEY (read from .env if present) and, for
// --apply, the same NIN_HASH_SECRET the app uses.
import { existsSync } from 'node:fs';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { migratePrivateProfiles } from './lib/migrate-private-profiles.mjs';

// Same precedence as Next.js: variables already set win, then .env.local, then .env.
for (const file of ['.env.local', '.env']) {
  if (existsSync(file)) process.loadEnvFile(file);
}

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const projectId = args.find((a) => a.startsWith('--project='))?.slice('--project='.length);
const unknown = args.filter((a) => a !== '--apply' && !a.startsWith('--project='));

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (unknown.length) fail(`Unknown argument: ${unknown.join(' ')}`);
if (!projectId) fail('Name the Firebase project explicitly: --project=<projectId>');

if (process.env.FIRESTORE_EMULATOR_HOST) {
  initializeApp({ projectId });
} else {
  const key = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (!key) fail('FIREBASE_SERVICE_ACCOUNT_KEY is not set.');
  const account = JSON.parse(key);
  if (account.project_id !== projectId) {
    fail(`The service account belongs to "${account.project_id}", not "${projectId}".`);
  }
  initializeApp({ credential: cert(account), projectId });
}

console.log(`Project: ${projectId}  Mode: ${apply ? 'APPLY' : 'dry run (no writes)'}`);

const summary = await migratePrivateProfiles(getFirestore(), {
  apply,
  secret: process.env.NIN_HASH_SECRET,
  log: (line) => console.log(line),
});

console.log(summary);
if (summary.markedVerified > 0) {
  console.log(
    `Note: ${summary.markedVerified} user(s) are marked verified or badged. The old app let the browser ` +
      'set those fields, so review them; this script does not change them.',
  );
}
