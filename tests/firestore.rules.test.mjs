// Firestore security rules tests. Run with: npm run test:rules
// Requires the Firestore emulator (Java 11+), started by `firebase emulators:exec`.
import { test, beforeEach, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, getDoc, addDoc, collection, Timestamp } from 'firebase/firestore';

let env;
const NOW = new Date().toISOString();

const asUser = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

async function seed() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users', 'seller1'), { id: 'seller1', firstName: 'Sam', lastName: 'Seller', role: 'seller', badge: 'none', verificationStatus: 'pending', ninVerified: false });
    await setDoc(doc(db, 'users', 'seller1', 'private', 'profile'), { email: 'seller@example.com', phone: '08011111111' });
    await setDoc(doc(db, 'users', 'buyer1'), { id: 'buyer1', firstName: 'Bola', lastName: 'Buyer', role: 'buyer', badge: 'none' });
    await setDoc(doc(db, 'listings', 'L1'), { sellerId: 'seller1', status: 'active', wasteTypeLabel: 'Rice husk', pricePerKg: 100, quantityKg: 500, moqKg: 50 });
    await setDoc(doc(db, 'orders', 'O-held'), { id: 'O-held', buyerId: 'buyer1', sellerId: 'seller1', status: 'payment_held', totalAmount: 1000, updatedAt: NOW });
    await setDoc(doc(db, 'orders', 'O-ready'), { id: 'O-ready', buyerId: 'buyer1', sellerId: 'seller1', status: 'ready_for_pickup', totalAmount: 1000, updatedAt: NOW });
    await setDoc(doc(db, 'checkouts', 'AGR1700000000ABCDEF12'), { buyerId: 'buyer1', status: 'pending', amountKobo: 100000 });
  });
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'agriloop-rules-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(seed);

// ---- Users and verification ----

test('a user cannot grant themselves a badge', async () => {
  await assertFails(updateDoc(doc(asUser('buyer1'), 'users', 'buyer1'), { badge: 'gold' }));
});

test('a user cannot mark themselves NIN-verified', async () => {
  await assertFails(updateDoc(doc(asUser('seller1'), 'users', 'seller1'), { ninVerified: true, verificationStatus: 'verified' }));
});

test('an owner can update allowed profile fields', async () => {
  await assertSucceeds(updateDoc(doc(asUser('buyer1'), 'users', 'buyer1'), { businessName: 'Farm Co', updatedAt: NOW }));
});

test('public profiles are readable without sign-in', async () => {
  await assertSucceeds(getDoc(doc(anon(), 'users', 'seller1')));
});

test('private contact details are not readable by other users', async () => {
  await assertFails(getDoc(doc(asUser('buyer1'), 'users', 'seller1', 'private', 'profile')));
});

test('private contact details are readable by their owner', async () => {
  await assertSucceeds(getDoc(doc(asUser('seller1'), 'users', 'seller1', 'private', 'profile')));
});

test('a client cannot create a profile directly', async () => {
  await assertFails(setDoc(doc(asUser('new1'), 'users', 'new1'), { id: 'new1', badge: 'gold' }));
});

// ---- Listings ----

test('a seller can create a valid listing', async () => {
  await assertSucceeds(addDoc(collection(asUser('seller2'), 'listings'), {
    sellerId: 'seller2', status: 'active', wasteTypeLabel: 'Cassava peel', pricePerKg: 40, quantityKg: 200, moqKg: 20,
  }));
});

test('a listing with a negative price is rejected', async () => {
  await assertFails(addDoc(collection(asUser('seller2'), 'listings'), {
    sellerId: 'seller2', status: 'active', wasteTypeLabel: 'Cassava peel', pricePerKg: -5, quantityKg: 200,
  }));
});

test('a listing cannot be created on behalf of another seller', async () => {
  await assertFails(addDoc(collection(asUser('buyer1'), 'listings'), {
    sellerId: 'seller1', status: 'active', wasteTypeLabel: 'Rice husk', pricePerKg: 100, quantityKg: 10,
  }));
});

test('a listing cannot be handed to a different seller', async () => {
  await assertFails(updateDoc(doc(asUser('seller1'), 'listings', 'L1'), { sellerId: 'buyer1' }));
});

test('the owner can update a listing price', async () => {
  await assertSucceeds(updateDoc(doc(asUser('seller1'), 'listings', 'L1'), { pricePerKg: 120 }));
});

// ---- Orders ----

test('a client cannot create an order, even marked as paid', async () => {
  await assertFails(addDoc(collection(asUser('buyer1'), 'orders'), {
    buyerId: 'buyer1', sellerId: 'seller1', status: 'payment_held', totalAmount: 1,
  }));
});

test('a buyer cannot skip straight to completed from payment_held', async () => {
  await assertFails(updateDoc(doc(asUser('buyer1'), 'orders', 'O-held'), { status: 'completed', updatedAt: NOW }));
});

test('a seller can confirm a paid order', async () => {
  await assertSucceeds(updateDoc(doc(asUser('seller1'), 'orders', 'O-held'), { status: 'seller_confirmed', timelineConfirmedAt: NOW, updatedAt: NOW }));
});

test('a seller cannot confirm receipt on the buyer’s behalf', async () => {
  await assertFails(updateDoc(doc(asUser('seller1'), 'orders', 'O-ready'), { status: 'completed', updatedAt: NOW }));
});

test('a buyer can confirm receipt once ready for pickup', async () => {
  await assertSucceeds(updateDoc(doc(asUser('buyer1'), 'orders', 'O-ready'), { status: 'completed', timelineCompletedAt: NOW, updatedAt: NOW }));
});

test('neither party can cancel a paid order from the client, because it must be refunded', async () => {
  const change = { status: 'cancelled', updatedAt: NOW };
  await assertFails(updateDoc(doc(asUser('buyer1'), 'orders', 'O-held'), change));
  await assertFails(updateDoc(doc(asUser('seller1'), 'orders', 'O-held'), change));
});

test('an order cannot be re-priced by either party', async () => {
  await assertFails(updateDoc(doc(asUser('seller1'), 'orders', 'O-held'), { totalAmount: 1, updatedAt: NOW }));
  await assertFails(updateDoc(doc(asUser('buyer1'), 'orders', 'O-held'), { status: 'disputed', totalAmount: 1, updatedAt: NOW }));
});

test('an unrelated user cannot read or change an order', async () => {
  await assertFails(getDoc(doc(asUser('other1'), 'orders', 'O-held')));
  await assertFails(updateDoc(doc(asUser('other1'), 'orders', 'O-held'), { status: 'cancelled', updatedAt: NOW }));
});

// ---- Checkouts ----

test('checkouts are never readable or writable by clients', async () => {
  await assertFails(getDoc(doc(asUser('buyer1'), 'checkouts', 'AGR1700000000ABCDEF12')));
  await assertFails(setDoc(doc(asUser('buyer1'), 'checkouts', 'AGR1700000000ABCDEF99'), { buyerId: 'buyer1', status: 'paid' }));
});

// ---- Badges ----

const listing = { sellerId: 'seller1', status: 'active', wasteTypeLabel: 'Rice husk', pricePerKg: 100, quantityKg: 500, moqKg: 50 };

test('a seller cannot give a listing a badge they were not awarded', async () => {
  await assertFails(setDoc(doc(asUser('seller1'), 'listings', 'L2'), { ...listing, sellerBadge: 'gold' }));
  await assertFails(updateDoc(doc(asUser('seller1'), 'listings', 'L1'), { sellerBadge: 'gold' }));
});

test('a seller can publish with no badge', async () => {
  await assertSucceeds(setDoc(doc(asUser('seller1'), 'listings', 'L3'), { ...listing, sellerBadge: 'none' }));
});
