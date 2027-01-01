import 'server-only';
import { createHmac } from 'crypto';
import { getIdentityAccessToken, identityConfig } from './interswitch-identity';
import { requireEnv, isProduction } from './env';
import { UserError } from './errors';

export interface NinCheck {
  matched: boolean;
  message: string;
  ninFingerprint: string;
}

const DEMO_NIN = '12345678901';

/** Demo NIN is allowed only outside production and only when explicitly enabled. */
function demoIdentityAllowed(): boolean {
  return !isProduction() && process.env.ALLOW_DEMO_IDENTITY === 'true';
}

/** Keyed fingerprint of a NIN. Stored instead of the NIN itself. */
export function ninFingerprint(nin: string): string {
  const secret = requireEnv('NIN_HASH_SECRET');
  return createHmac('sha256', secret).update(nin).digest('hex');
}

function nameTokens(value: string): string[] {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z]+/)
    .filter((t) => t.length > 1);
}

/**
 * The claimed name must match the NIN record on both sides: at least one of
 * the claimed first-name tokens must appear in the record's first name, and
 * at least one claimed last-name token in the record's last name.
 */
export function namesMatch(
  claimed: { firstName: string; lastName: string },
  record: { firstName: string; lastName: string },
): boolean {
  const claimedFirst = nameTokens(claimed.firstName);
  const claimedLast = nameTokens(claimed.lastName);
  const recordFirst = nameTokens(record.firstName);
  const recordLast = nameTokens(record.lastName);
  if (!claimedFirst.length || !claimedLast.length || !recordFirst.length || !recordLast.length) {
    return false;
  }
  const firstOk = claimedFirst.some((t) => recordFirst.includes(t) || recordLast.includes(t));
  const lastOk = claimedLast.some((t) => recordLast.includes(t) || recordFirst.includes(t));
  return firstOk && lastOk;
}

interface NinRecord {
  firstName: string;
  lastName: string;
}

async function fetchNinRecord(nin: string): Promise<NinRecord | null> {
  const cfg = identityConfig();
  const token = await getIdentityAccessToken();
  const res = await fetch(`${cfg.identityBaseUrl}/api/v1/identity/nin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ nin }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 404) return null;
  // Any other refusal is our problem, not proof that the NIN does not exist.
  if (!res.ok) throw new Error(`Identity service answered HTTP ${res.status}`);
  const data = (await res.json()) as Partial<NinRecord> & { valid?: boolean };
  if (!data.firstName || !data.lastName) return null;
  return { firstName: data.firstName, lastName: data.lastName };
}

/**
 * Verify a NIN against the claimed name. Returns a result rather than
 * throwing on a mismatch, and never returns fake success on a service error.
 */
export async function checkNin(
  nin: string,
  claimed: { firstName: string; lastName: string },
): Promise<NinCheck> {
  const fingerprint = ninFingerprint(nin);

  if (nin === DEMO_NIN) {
    if (!demoIdentityAllowed()) {
      return { matched: false, message: 'This NIN cannot be used here.', ninFingerprint: fingerprint };
    }
    return { matched: true, message: 'Demo identity accepted (non-production only).', ninFingerprint: fingerprint };
  }

  let record: NinRecord | null;
  try {
    record = await fetchNinRecord(nin);
  } catch (error) {
    console.error('Identity service error', error instanceof Error ? error.name : 'unknown');
    throw new UserError('We could not reach the identity service. Please try again shortly.');
  }

  if (!record) {
    return { matched: false, message: 'No identity record was found for this NIN.', ninFingerprint: fingerprint };
  }
  if (!namesMatch(claimed, record)) {
    return {
      matched: false,
      message: 'The name on your profile does not match the NIN record. Check the spelling of your name.',
      ninFingerprint: fingerprint,
    };
  }
  return { matched: true, message: 'Identity verified.', ninFingerprint: fingerprint };
}
