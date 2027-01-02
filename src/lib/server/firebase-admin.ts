import 'server-only';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { requireEnv } from './env';

/**
 * Firebase Admin SDK, server only. Admin access bypasses Firestore rules, so
 * this module must never be imported from a client component.
 *
 * Credentials: FIREBASE_SERVICE_ACCOUNT_KEY (JSON of a service account), or
 * Application Default Credentials when running on Firebase App Hosting.
 */
function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;

  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (serviceAccount) {
    return initializeApp({ credential: cert(JSON.parse(serviceAccount)) });
  }

  return initializeApp({
    projectId: requireEnv('NEXT_PUBLIC_FIREBASE_PROJECT_ID'),
  });
}

export function adminAuth() {
  return getAuth(getAdminApp());
}

export function adminDb() {
  return getFirestore(getAdminApp());
}
