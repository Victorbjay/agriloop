'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createUserWithEmailAndPassword, signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import Navbar from '@/components/layout/Navbar';
import { useFirebase } from '@/firebase';
import { createProfileAction, verifyNinAction } from '@/app/actions/profile';

type SignupStep = 'BASIC' | 'ROLE' | 'NIN_VALIDATION' | 'SUCCESS';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Please try again.');

const HEADINGS: Record<SignupStep, [string, string]> = {
  BASIC: ['Create an account', 'Buy or sell what is left after harvest.'],
  ROLE: ['How will you use AgriLoop?', 'You can change this later from your dashboard.'],
  NIN_VALIDATION: ['Check your identity', 'Optional for now. A successful check adds a badge to your profile.'],
  SUCCESS: ['Your account is ready', 'Your account has been created.'],
};

const ROLES = [
  ['seller', 'I want to sell', 'List by-products from my farm or mill.'],
  ['buyer', 'I want to buy', 'Order by-products from sellers.'],
] as const;

const label = 'mb-1.5 block text-sm font-semibold';

export default function SignupPage() {
  const { auth } = useFirebase();
  const router = useRouter();

  const [step, setStep] = useState<SignupStep>('BASIC');
  const [loading, setLoading] = useState(false);
  const [role, setRole] = useState<'seller' | 'buyer'>('seller');
  const [nin, setNin] = useState('');
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });

  const set = (key: keyof typeof formData) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFormData({ ...formData, [key]: e.target.value });

  const handleBasicInfo = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!formData.email || !formData.password || !formData.firstName) {
      setError('Please fill in your first name, email and password.');
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setError('The two passwords do not match.');
      return;
    }
    if (formData.password.length < 8) {
      setError('The password must be at least 8 characters.');
      return;
    }
    setStep('ROLE');
  };

  /** Create the auth account and its server-side profile. Used for every signup path. */
  const createAccountAndProfile = async (chosenRole: 'seller' | 'buyer') => {
    const credential = await createUserWithEmailAndPassword(auth, formData.email, formData.password);
    const idToken = await credential.user.getIdToken();
    await createProfileAction({
      idToken,
      role: chosenRole,
      firstName: formData.firstName,
      lastName: formData.lastName,
      phone: formData.phone,
    });
  };

  const handleRoleSelection = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await createAccountAndProfile(role);
      if (role === 'seller') {
        setStep('NIN_VALIDATION');
      } else {
        setStep('SUCCESS');
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  };

  const handleNinValidation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedNin = nin.trim();
    if (!/^\d{11}$/.test(trimmedNin)) {
      setError('A NIN is 11 digits.');
      return;
    }
    if (!auth.currentUser) {
      setError('You are not signed in. Log in, then check your NIN from the verification page.');
      return;
    }
    setLoading(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const result = await verifyNinAction({ idToken, nin: trimmedNin });
      if (result.verified) {
        setStep('SUCCESS');
      } else {
        setError(result.message);
      }
    } catch (err) {
      const message = messageOf(err);
      // Production builds replace server error text with a generic notice.
      setError(
        message.includes('Server Components render')
          ? 'We could not complete the check, so you are not verified. You can try again later.'
          : message,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    setError('');
    setLoading(true);
    const provider = new GoogleAuthProvider();
    try {
      const result = await signInWithPopup(auth, provider);
      const nameParts = result.user.displayName?.split(' ') || ['', ''];
      const idToken = await result.user.getIdToken();
      // Google sign-up starts as a buyer. Sellers verify their NIN from the verify page.
      await createProfileAction({
        idToken,
        role: 'buyer',
        firstName: nameParts[0] ?? '',
        lastName: nameParts.slice(1).join(' '),
        phone: '',
      });
      router.push('/dashboard');
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoading(false);
    }
  };

  const [title, intro] = HEADINGS[step];
  const alert = error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>;

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-lg px-4 py-12">
        <h1 className="text-4xl font-extrabold">{title}</h1>
        <p className="mt-2 text-muted-foreground">{intro}</p>

        {step === 'BASIC' && (
          <>
            <form onSubmit={handleBasicInfo} className="mt-8 space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="first-name" className={label}>First name</label>
                  <input id="first-name" autoComplete="given-name" className="field" value={formData.firstName} onChange={set('firstName')} />
                </div>
                <div>
                  <label htmlFor="last-name" className={label}>Last name</label>
                  <input id="last-name" autoComplete="family-name" className="field" value={formData.lastName} onChange={set('lastName')} />
                </div>
              </div>
              <div>
                <label htmlFor="email" className={label}>Email address</label>
                <input id="email" type="email" autoComplete="email" className="field" value={formData.email} onChange={set('email')} />
              </div>
              <div>
                <label htmlFor="phone" className={label}>Phone number</label>
                <input id="phone" type="tel" autoComplete="tel" aria-describedby="phone-hint" className="field" value={formData.phone} onChange={set('phone')} />
                <p id="phone-hint" className="mt-1 text-sm text-muted-foreground">If you sell, buyers who pay for your lots can see it.</p>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="password" className={label}>Password</label>
                  <input id="password" type="password" autoComplete="new-password" minLength={8} aria-describedby="password-hint" className="field" value={formData.password} onChange={set('password')} />
                  <p id="password-hint" className="mt-1 text-sm text-muted-foreground">At least 8 characters.</p>
                </div>
                <div>
                  <label htmlFor="confirm-password" className={label}>Confirm password</label>
                  <input id="confirm-password" type="password" autoComplete="new-password" className="field" value={formData.confirmPassword} onChange={set('confirmPassword')} />
                </div>
              </div>
              {alert}
              <button type="submit" className="btn w-full" disabled={loading}>Continue</button>
            </form>
            <button type="button" className="btn-quiet mt-3 w-full" onClick={handleGoogleSignup} disabled={loading}>
              Sign up with Google
            </button>
            <p className="mt-4 text-sm text-muted-foreground">
              By signing up you agree to the <Link href="/terms" className="underline">terms</Link> and{' '}
              <Link href="/privacy" className="underline">privacy policy</Link>.
            </p>
          </>
        )}

        {step === 'ROLE' && (
          <form onSubmit={handleRoleSelection} className="mt-8 space-y-5">
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="sr-only">Account type</legend>
              {ROLES.map(([value, name, text]) => (
                <label key={value} className="flex cursor-pointer gap-3 rounded-lg border border-input bg-card p-4 has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary">
                  <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="mt-1 accent-primary" />
                  <span>
                    <span className="block font-semibold">{name}</span>
                    <span className="block text-sm text-muted-foreground">{text}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            {alert}
            <button type="submit" className="btn w-full" disabled={loading}>
              {loading ? 'Creating your account' : 'Create account'}
            </button>
          </form>
        )}

        {step === 'NIN_VALIDATION' && (
          <form onSubmit={handleNinValidation} className="mt-8 space-y-5">
            <div>
              <label htmlFor="nin" className={label}>National Identification Number (NIN)</label>
              <input id="nin" inputMode="numeric" autoComplete="off" maxLength={11} aria-describedby="nin-hint" className="field" value={nin} onChange={(e) => setNin(e.target.value)} />
              <p id="nin-hint" className="mt-1 text-sm text-muted-foreground">
                11 digits. The name on your account is compared with the NIN record. See the{' '}
                <Link href="/privacy" className="underline">privacy policy</Link>.
              </p>
            </div>
            {alert}
            <button type="submit" className="btn w-full" disabled={loading}>
              {loading ? 'Checking' : 'Check my NIN'}
            </button>
            <Link href="/dashboard" className="btn-quiet w-full">Do this later</Link>
          </form>
        )}

        {step === 'SUCCESS' && (
          <Link href="/dashboard" className="btn mt-8 w-full">Go to your dashboard</Link>
        )}

        {step === 'BASIC' && (
          <p className="mt-8 border-t border-border pt-6">
            Already have an account? <Link href="/login" className="font-semibold text-primary underline">Log in</Link>
          </p>
        )}
      </main>
    </>
  );
}
