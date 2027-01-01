'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import { confirmCheckoutAction } from '@/app/actions/checkout';
import { unwrap } from '@/lib/action-result';
import { useCart } from '@/context/cart-context';
import { useUser } from '@/firebase';
import { naira } from '@/lib/materials';
import type { Settlement } from '@/lib/server/settlement';

type View = Settlement | { status: 'checking' } | { status: 'error'; message: string };

/** Where Paystack sends the buyer back. The server asks Paystack what really happened. */
function Result() {
  const reference = useSearchParams().get('reference') ?? '';
  const { user, isUserLoading } = useUser();
  const { clearCart } = useCart();
  const [view, setView] = useState<View>({ status: 'checking' });
  const started = useRef(false);

  const check = useCallback(async () => {
    if (!user) return;
    setView({ status: 'checking' });
    try {
      const result = unwrap(await confirmCheckoutAction({ idToken: await user.getIdToken(), txnRef: reference }));
      if (result.status === 'paid') clearCart();
      setView(result);
    } catch (error) {
      setView({ status: 'error', message: error instanceof Error ? error.message : 'We could not check the payment.' });
    }
  }, [user, reference, clearCart]);

  useEffect(() => {
    if (!user || started.current) return;
    started.current = true;
    void check();
  }, [user, check]);

  let title = 'Checking your payment';
  let text = 'This takes a few seconds.';
  if (!isUserLoading && !user) {
    title = 'Log in to see your payment';
    text = 'If you paid, your order is safe and will appear on your dashboard.';
  } else if (view.status === 'paid') {
    title = view.orderCount > 0 ? 'Payment received' : 'We are refunding you';
    text =
      (view.orderCount > 0 ? `${view.orderCount} ${view.orderCount === 1 ? 'order' : 'orders'} made. Each seller will now confirm. ` : '') +
      (view.refundNaira > 0 ? `${naira(view.refundNaira)} could not be filled and is being refunded.` : '');
  } else if (view.status === 'pending') {
    title = 'Payment not confirmed yet';
    text = 'Paystack has not confirmed it. Your cart is kept. Check again before paying a second time.';
  } else if (view.status === 'failed' || view.status === 'error') {
    title = 'Payment not confirmed';
    text = view.message;
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-3xl font-extrabold">{title}</h1>
      <p role="status" className="mt-3 text-muted-foreground">{text}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {(view.status === 'pending' || view.status === 'error') && (
          <button type="button" className="btn" onClick={check}>Check again</button>
        )}
        <Link href={user ? '/dashboard' : '/login'} className="btn-quiet">{user ? 'Go to dashboard' : 'Log in'}</Link>
        <Link href="/marketplace" className="btn-quiet">Marketplace</Link>
      </div>
    </main>
  );
}

export default function PaymentCallbackPage() {
  return (
    <>
      <Navbar />
      <Suspense>
        <Result />
      </Suspense>
    </>
  );
}
