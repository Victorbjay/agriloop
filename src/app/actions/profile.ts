'use server';

import { requireCaller } from '@/lib/server/auth';
import { adminDb } from '@/lib/server/firebase-admin';
import { checkNin } from '@/lib/server/identity';

export type UserRole = 'seller' | 'buyer';

export interface CreateProfileInput {
  idToken: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phone: string;
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * Create the caller's profile. Verification fields (badge, ninVerified,
 * verificationStatus) are always set here, never taken from the client.
 * Refuses to overwrite an existing profile.
 */
export async function createProfileAction(input: CreateProfileInput) {
  const caller = await requireCaller(input.idToken);
  const role: UserRole = input.role === 'seller' ? 'seller' : 'buyer';
  const firstName = clean(input.firstName, 60);
  const lastName = clean(input.lastName, 60);
  const phone = clean(input.phone, 20);
  if (!firstName) throw new Error('First name is required.');

  const db = adminDb();
  const userRef = db.collection('users').doc(caller.uid);
  const existing = await userRef.get();
  if (existing.exists) {
    return { created: false as const };
  }

  const now = new Date().toISOString();
  const batch = db.batch();
  batch.set(userRef, {
    id: caller.uid,
    role,
    firstName,
    lastName,
    businessName: '',
    ninVerified: false,
    cacVerified: false,
    verificationStatus: 'pending',
    badge: 'none',
    createdAt: now,
    updatedAt: now,
  });
  batch.set(userRef.collection('private').doc('profile'), {
    email: caller.email,
    phone,
    address: '',
    latitude: 0,
    longitude: 0,
    createdAt: now,
    updatedAt: now,
  });
  await batch.commit();
  return { created: true as const };
}

export interface VerifyNinInput {
  idToken: string;
  nin: string;
}

/**
 * Verify the seller's NIN. The name compared is the one stored on the
 * profile, not one the client sends, so the check cannot be talked around.
 */
export async function verifyNinAction(input: VerifyNinInput) {
  const caller = await requireCaller(input.idToken);
  const nin = clean(input.nin, 11);
  if (!/^\d{11}$/.test(nin)) {
    return { verified: false as const, message: 'NIN must be 11 digits.' };
  }

  const db = adminDb();
  const userRef = db.collection('users').doc(caller.uid);
  const userSnap = await userRef.get();
  if (!userSnap.exists) {
    throw new Error('Create your profile before verifying your identity.');
  }
  const profile = userSnap.data() as { firstName: string; lastName: string };

  const result = await checkNin(nin, { firstName: profile.firstName, lastName: profile.lastName });
  if (!result.matched) {
    return { verified: false as const, message: result.message };
  }

  const now = new Date().toISOString();
  const batch = db.batch();
  batch.update(userRef, {
    ninVerified: true,
    verificationStatus: 'verified',
    verifiedAt: now,
    badge: 'bronze',
    updatedAt: now,
  });
  batch.set(
    userRef.collection('private').doc('identity'),
    { ninFingerprint: result.ninFingerprint, ninLast4: nin.slice(-4), verifiedAt: now },
    { merge: true },
  );
  await batch.commit();
  return { verified: true as const, message: result.message };
}
