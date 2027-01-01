import 'server-only';
import { adminAuth } from './firebase-admin';
import { UserError } from './errors';

export interface Caller {
  uid: string;
  email: string;
}

/**
 * Verify a Firebase ID token sent from the browser and return the caller.
 * Every server action that writes data must start with this check; it is the
 * only trusted source of who the user is.
 */
export async function requireCaller(idToken: unknown): Promise<Caller> {
  if (typeof idToken !== 'string' || idToken.length === 0) {
    throw new UserError('You need to be signed in to do that.');
  }
  const decoded = await adminAuth().verifyIdToken(idToken, true);
  if (!decoded.email) {
    throw new UserError('Your account has no email address.');
  }
  return { uid: decoded.uid, email: decoded.email };
}
