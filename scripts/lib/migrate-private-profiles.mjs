// Moves private data out of the publicly readable users/{uid} documents.
//
//   email, phone, address, latitude, longitude -> users/{uid}/private/profile
//   nin                                        -> users/{uid}/private/identity
//                                                 (keyed fingerprint + last 4 only)
//
// The listed fields are then deleted from the public document. Each user is
// written in one atomic batch, so a failure never deletes data without first
// saving it. Safe to run again: users with nothing left to move are skipped.
//
// Nothing here logs field values: only user IDs and field names.
import { createHmac } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';

const PROFILE_FIELDS = ['email', 'phone', 'address', 'latitude', 'longitude'];

/** Must stay identical to ninFingerprint() in src/lib/server/identity.ts. */
export function fingerprint(nin, secret) {
  return createHmac('sha256', secret).update(nin).digest('hex');
}

/**
 * @param {FirebaseFirestore.Firestore} db
 * @param {{ apply?: boolean, secret?: string, log?: (line: string) => void }} options
 */
export async function migratePrivateProfiles(db, { apply = false, secret, log = () => {} } = {}) {
  const users = await db.collection('users').get();
  const has = (data, key) => Object.prototype.hasOwnProperty.call(data, key);

  // Check up front so an apply never stops half way for a missing secret.
  if (apply && !secret && users.docs.some((d) => String(d.data().nin ?? '').trim())) {
    throw new Error('NIN_HASH_SECRET is required: at least one user still has a stored NIN.');
  }

  const summary = { scanned: users.size, toMigrate: 0, migrated: 0, withNin: 0, markedVerified: 0 };

  for (const userDoc of users.docs) {
    const data = userDoc.data();
    if (data.ninVerified === true || (data.badge && data.badge !== 'none')) summary.markedVerified++;

    const present = [...PROFILE_FIELDS, 'nin'].filter((key) => has(data, key));
    if (present.length === 0) continue;

    const nin = String(data.nin ?? '').trim();
    summary.toMigrate++;
    if (nin) summary.withNin++;
    log(`${apply ? 'migrating' : 'would migrate'} ${userDoc.id}: ${present.join(', ')}`);
    if (!apply) continue;

    const profileRef = userDoc.ref.collection('private').doc('profile');
    const identityRef = userDoc.ref.collection('private').doc('identity');

    await db.runTransaction(async (tx) => {
      const fresh = (await tx.get(userDoc.ref)).data() ?? {};
      const profile = (await tx.get(profileRef)).data() ?? {};
      const identity = (await tx.get(identityRef)).data() ?? {};
      const now = new Date().toISOString();

      // Values already in the private document are newer: never overwrite them
      // with the old public copy, unless the private value is empty.
      const moved = {};
      for (const key of PROFILE_FIELDS) {
        const isEmpty = profile[key] === undefined || profile[key] === '' || profile[key] === 0;
        if (has(fresh, key) && isEmpty) moved[key] = fresh[key];
      }
      if (Object.keys(moved).length > 0) {
        tx.set(profileRef, { ...moved, updatedAt: now }, { merge: true });
      }

      const freshNin = String(fresh.nin ?? '').trim();
      if (freshNin && !identity.ninFingerprint) {
        tx.set(
          identityRef,
          { ninFingerprint: fingerprint(freshNin, secret), ninLast4: freshNin.slice(-4) },
          { merge: true },
        );
      }

      const removals = {};
      for (const key of [...PROFILE_FIELDS, 'nin']) {
        if (has(fresh, key)) removals[key] = FieldValue.delete();
      }
      if (Object.keys(removals).length > 0) tx.update(userDoc.ref, removals);
    });
    summary.migrated++;
  }

  return summary;
}
