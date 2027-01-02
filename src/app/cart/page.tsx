'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import { Texture } from '@/components/brand/Texture';
import { createCheckoutAction } from '@/app/actions/checkout';
import { unwrap } from '@/lib/action-result';
import { useCart } from '@/context/cart-context';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { naira, textureFor, weight } from '@/lib/materials';

export default function CartPage() {
  const { items, removeFromCart, totalPrice } = useCart();
  const { user } = useUser();
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const pay = async () => {
    if (!user) {
      router.push('/login');
      return;
    }
    setBusy(true);
    try {
      const idToken = await user.getIdToken();
      // The server prices the cart; only IDs and quantities are sent.
      const { url } = unwrap(await createCheckoutAction({
        idToken,
        items: items.map((item) => ({ listingId: item.id, quantityKg: item.quantity })),
      }));
      window.location.assign(url);
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Could not start payment',
        description: error instanceof Error ? error.message : 'Please try again.',
      });
      setBusy(false);
    }
  };

  return (
    <>
      <Navbar />
      {items.length === 0 ? (
        <main className="mx-auto max-w-xl px-4 py-24 text-center">
          <h1 className="text-3xl font-extrabold">Your cart is empty</h1>
          <p className="mt-2 text-muted-foreground">Add a lot from the marketplace and it will show up here.</p>
          <Link href="/marketplace" className="btn mt-6">Browse the marketplace</Link>
        </main>
      ) : (
        <main className="mx-auto w-full max-w-3xl px-4 py-10">
          <h1 className="text-4xl font-extrabold">Your cart</h1>
          <ul className="mt-6 divide-y divide-border border-y border-border">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 py-4">
                <Texture material={textureFor(item.wasteType)} seed={item.id} className="h-20 w-20 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <Link href={`/marketplace/${item.id}`} className="font-semibold underline-offset-4 hover:underline">{item.wasteTypeLabel}</Link>
                  <p className="text-sm text-muted-foreground">{weight(item.quantity)} from {item.sellerName} at {naira(item.pricePerKg)}/kg</p>
                  <button type="button" className="text-sm underline" onClick={() => removeFromCart(item.id)}>Remove</button>
                </div>
                <p className="font-semibold tabular-nums">{naira(item.pricePerKg * item.quantity)}</p>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex items-baseline justify-between">
            <span className="text-lg">Total</span>
            <span className="font-headline text-4xl font-extrabold tabular-nums">{naira(totalPrice)}</span>
          </div>
          <button type="button" className="btn mt-6 w-full" disabled={busy} onClick={pay}>
            {busy ? 'Opening Paystack' : user ? 'Pay with Paystack' : 'Log in to pay'}
          </button>
          <p className="mt-3 text-center text-sm text-muted-foreground">
            Final prices and stock are checked again before you pay. If something sells out while you are paying, that part is refunded.
          </p>
        </main>
      )}
    </>
  );
}
