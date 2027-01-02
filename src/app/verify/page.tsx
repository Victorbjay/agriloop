'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import { useUser } from '@/firebase';
import { verifyNinAction } from '@/app/actions/profile';
import { unwrap } from '@/lib/action-result';

export default function VerificationPage() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();

  const [verified, setVerified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [nin, setNin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isUserLoading && !user) router.push('/login');
  }, [isUserLoading, user, router]);

  // Verification runs entirely on the server: it checks the NIN and writes the badge.
  const handleNinValidation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedNin = nin.trim();
    if (!/^\d{11}$/.test(trimmedNin)) {
      setError('A NIN is 11 digits.');
      return;
    }
    if (!user) return;
    setLoading(true);
    try {
      const idToken = await user.getIdToken();
      const result = unwrap(await verifyNinAction({ idToken, nin: trimmedNin }));
      if (result.verified) {
        setVerified(true);
      } else {
        setError(result.message);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      // Production builds replace server error text with a generic notice.
      setError(
        !message || message.includes('Server Components render')
          ? 'We could not complete the check, so you are not verified. Please try again later.'
          : message,
      );
    } finally {
      setLoading(false);
    }
  };

  if (isUserLoading || !user) {
    return (
      <>
        <Navbar />
        <main className="mx-auto max-w-lg px-4 py-24 text-center">
          <p role="status" className="text-muted-foreground">Loading</p>
        </main>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-lg px-4 py-12">
        {verified ? (
          <div role="status">
            <h1 className="text-4xl font-extrabold">Identity verified</h1>
            <p className="mt-2 text-muted-foreground">Your profile now has a bronze badge.</p>
            <Link href="/dashboard" className="btn mt-8 w-full">Back to your dashboard</Link>
          </div>
        ) : (
          <>
            <h1 className="text-4xl font-extrabold">Verify your identity</h1>
            <p className="mt-2 text-muted-foreground">
              We send your NIN to an identity checking service and compare the record with the name on your profile. If
              they match, your profile gets a bronze badge. The service is not always available, and a check can fail.
            </p>
            <form onSubmit={handleNinValidation} className="mt-8 space-y-5">
              <div>
                <label htmlFor="nin" className="mb-1.5 block text-sm font-semibold">National Identification Number (NIN)</label>
                <input
                  id="nin"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={11}
                  aria-describedby="nin-hint"
                  className="field"
                  value={nin}
                  onChange={(e) => setNin(e.target.value)}
                />
                <p id="nin-hint" className="mt-1 text-sm text-muted-foreground">
                  11 digits. AgriLoop keeps the last four digits and a coded fingerprint, not the full number. See the{' '}
                  <Link href="/privacy" className="underline">privacy policy</Link>.
                </p>
              </div>
              {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
              <button type="submit" className="btn w-full" disabled={loading}>
                {loading ? 'Checking' : 'Check my NIN'}
              </button>
              <Link href="/dashboard" className="btn-quiet w-full">Back to your dashboard</Link>
            </form>
          </>
        )}
      </main>
    </>
  );
}
