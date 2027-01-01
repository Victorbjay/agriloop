'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { GoogleAuthProvider, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import Navbar from '@/components/layout/Navbar';
import { useFirebase } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { createProfileAction } from '@/app/actions/profile';
import { unwrap } from '@/lib/action-result';

const codeOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';

/** Sign-in failures in plain words. Wrong email and wrong password read the same on purpose. */
function signInMessage(error: unknown): string {
  switch (codeOf(error)) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'The email or password is not correct.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a while, then try again.';
    case 'auth/network-request-failed':
      return 'We could not reach the sign-in service. Check your connection and try again.';
    default:
      return error instanceof Error ? error.message : 'Please try again.';
  }
}

export default function LoginPage() {
  const { auth } = useFirebase();
  const { toast } = useToast();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const showReset = (value: boolean) => {
    setResetting(value);
    setError('');
    setNotice('');
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
      toast({ title: 'Welcome back', description: 'You are logged in.' });
      router.push('/dashboard');
    } catch (err) {
      setError(signInMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!email) {
      setError('Please enter your email address.');
      return;
    }
    setLoading(true);
    // The same answer whether or not the address is registered.
    const sent = 'If there is an account for that address, a link to reset the password is on its way. Check your spam folder too.';
    try {
      await sendPasswordResetEmail(auth, email);
      setNotice(sent);
    } catch (err) {
      if (codeOf(err) === 'auth/user-not-found') setNotice(sent);
      else setError(signInMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    const provider = new GoogleAuthProvider();
    try {
      const { user } = await signInWithPopup(auth, provider);
      const [firstName, ...rest] = (user.displayName ?? '').split(' ');
      // Does nothing if the profile already exists.
      unwrap(await createProfileAction({
        idToken: await user.getIdToken(),
        role: 'buyer',
        firstName: firstName || 'Member',
        lastName: rest.join(' '),
        phone: '',
      }));
      toast({ title: 'Signed in with Google', description: 'Welcome back.' });
      router.push('/dashboard');
    } catch (err) {
      setError(
        codeOf(err) === 'auth/operation-not-allowed'
          ? 'Google sign-in is not available right now. Use your email and password.'
          : signInMessage(err),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-md px-4 py-12">
        <h1 className="text-4xl font-extrabold">{resetting ? 'Reset your password' : 'Log in'}</h1>
        <p className="mt-2 text-muted-foreground">
          {resetting ? 'Enter your email and we will send you a link.' : 'Welcome back to AgriLoop.'}
        </p>

        <form onSubmit={resetting ? handleReset : handleEmailLogin} className="mt-8 space-y-5">
          <div>
            <label htmlFor="email" className="mb-1.5 block text-sm font-semibold">Email address</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className="field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {!resetting && (
            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-semibold">Password</label>
              <input
                id="password"
                type="password"
                autoComplete="current-password"
                className="field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button type="button" className="mt-2 text-sm underline" onClick={() => showReset(true)}>
                Forgot your password?
              </button>
            </div>
          )}

          {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
          <p role="status" className={notice ? 'rounded-lg border border-border bg-card p-3 text-sm' : 'sr-only'}>{notice}</p>

          <button type="submit" className="btn w-full" disabled={loading}>
            {resetting ? (loading ? 'Sending' : 'Send reset link') : loading ? 'Logging in' : 'Log in'}
          </button>
        </form>

        {resetting ? (
          <button type="button" className="mt-4 text-sm underline" onClick={() => showReset(false)}>
            Back to log in
          </button>
        ) : (
          <>
            <button type="button" className="btn-quiet mt-3 w-full" onClick={handleGoogleLogin} disabled={loading}>
              Continue with Google
            </button>
            <p className="mt-4 text-sm text-muted-foreground">
              By logging in you agree to the <Link href="/terms" className="underline">terms</Link> and{' '}
              <Link href="/privacy" className="underline">privacy policy</Link>.
            </p>
            <p className="mt-8 border-t border-border pt-6">
              New to AgriLoop? <Link href="/signup" className="font-semibold text-primary underline">Create an account</Link>
            </p>
          </>
        )}
      </main>
    </>
  );
}
