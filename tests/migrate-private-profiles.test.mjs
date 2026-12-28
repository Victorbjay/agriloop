// Run with: npm run test:migration (Firestore emulator, fake data only).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { migratePrivateProfiles, fingerprint } from '../scripts/lib/migrate-private-profiles.mjs';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Refusing to run outside the emulator.');
initializeApp({ projectId: 'agriloop-migration-test' });
const db = getFirestore();
const SECRET = 'test-secret';
const read = async (path) => (await db.doc(path).get()).data();

const legacy = {
  id: 'u1', firstName: 'Ada', role: 'seller', badge: 'bronze', ninVerified: true,
  email: 'ada@example.com', phone: '08000000001', address: '1 Farm Road', latitude: 6.5, longitude: 3.4,
  nin: '00000000001',
};

beforeEach(async () => {
  await db.recursiveDelete(db.collection('users'));
  await db.doc('users/u1').set(legacy);
  await db.doc('users/clean').set({ id: 'clean', firstName: 'Ben', badge: 'none' });
});

test('dry run reports but changes nothing', async () => {
  const summary = await migratePrivateProfiles(db, { secret: SECRET });
  assert.deepEqual(summary, { scanned: 2, toMigrate: 1, migrated: 0, withNin: 1, markedVerified: 1 });
  assert.deepEqual(await read('users/u1'), legacy);
  assert.equal(await read('users/u1/private/profile'), undefined);
});

test('apply moves private fields and never keeps the NIN', async () => {
  await migratePrivateProfiles(db, { apply: true, secret: SECRET });

  assert.deepEqual(await read('users/u1'), { id: 'u1', firstName: 'Ada', role: 'seller', badge: 'bronze', ninVerified: true });

  const profile = await read('users/u1/private/profile');
  assert.equal(profile.email, legacy.email);
  assert.equal(profile.phone, legacy.phone);
  assert.equal(profile.address, legacy.address);
  assert.equal(profile.latitude, legacy.latitude);
  assert.equal(profile.longitude, legacy.longitude);

  const identity = await read('users/u1/private/identity');
  assert.deepEqual(identity, { ninFingerprint: fingerprint(legacy.nin, SECRET), ninLast4: '0001' });
});

test('newer private values are not overwritten', async () => {
  await db.doc('users/u1/private/profile').set({ phone: '09099999999', address: '' });
  await migratePrivateProfiles(db, { apply: true, secret: SECRET });
  const profile = await read('users/u1/private/profile');
  assert.equal(profile.phone, '09099999999');
  assert.equal(profile.address, legacy.address);
});

test('a second run has nothing to do', async () => {
  await migratePrivateProfiles(db, { apply: true, secret: SECRET });
  const summary = await migratePrivateProfiles(db, { apply: true, secret: SECRET });
  assert.equal(summary.toMigrate, 0);
});

test('apply without the NIN secret writes nothing', async () => {
  await assert.rejects(migratePrivateProfiles(db, { apply: true }), /NIN_HASH_SECRET/);
  assert.deepEqual(await read('users/u1'), legacy);
});

test('logs never contain private values', async () => {
  const lines = [];
  await migratePrivateProfiles(db, { apply: true, secret: SECRET, log: (l) => lines.push(l) });
  const output = lines.join('\n');
  for (const value of [legacy.email, legacy.phone, legacy.nin, legacy.address]) {
    assert.ok(!output.includes(value));
  }
});
