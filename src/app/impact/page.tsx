'use client';

import Link from 'next/link';
import { collection, query, where } from 'firebase/firestore';
import Navbar from '@/components/layout/Navbar';
import { useCollection, useFirebase, useMemoFirebase } from '@/firebase';
import { weight } from '@/lib/materials';
import type { Listing } from '@/types';

export default function ImpactPage() {
  const { firestore } = useFirebase();

  // Listings are public. Orders are private, so sales are not totalled here.
  const activeListings = useMemoFirebase(
    () => query(collection(firestore, 'listings'), where('status', '==', 'active')),
    [firestore],
  );
  const { data: listings, error } = useCollection<Listing>(activeListings);

  const figures = listings && [
    ['Listed for sale now', weight(listings.reduce((sum, l) => sum + (Number(l.quantityKg) || 0), 0))],
    ['Open listings', listings.length.toLocaleString('en-NG')],
    ['Sellers with open listings', new Set(listings.map((l) => l.sellerId)).size.toLocaleString('en-NG')],
  ];

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-4xl px-4 py-12">
        <h1 className="text-4xl font-extrabold">Impact</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
          The aim is for more of what is left after harvest to be used instead of burned or dumped. Here is what we can
          count today.
        </p>

        <section aria-live="polite" className="mt-10">
          <h2 className="text-2xl font-bold">On the marketplace now</h2>
          {figures ? (
            <>
              <dl className="mt-4 grid gap-6 sm:grid-cols-3">
                {figures.map(([label, value]) => (
                  <div key={label} className="flex flex-col-reverse justify-end border-t-4 border-accent pt-4">
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="font-headline text-4xl font-extrabold tabular-nums text-primary">{value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-sm text-muted-foreground">
                Worked out from open listings, using the quantities sellers entered. Material listed is not the same as
                material sold or reused.
              </p>
            </>
          ) : (
            <p className="mt-4 text-muted-foreground">
              {error ? 'We could not load the figures. Please try again later.' : 'Counting the open listings.'}
            </p>
          )}
        </section>

        <section className="mt-12 border-t border-border pt-6">
          <h2 className="text-2xl font-bold">What we still need to measure</h2>
          <ul className="mt-4 list-disc space-y-3 pl-5">
            <li>The weight of material in completed orders, where the buyer has confirmed receipt.</li>
            <li>What sellers earn from those orders, once payouts are recorded.</li>
            <li>What buyers use the material for.</li>
          </ul>
          <p className="mt-4 text-muted-foreground">
            We do not publish figures for emissions avoided or changes in household income, because we do not measure them.
          </p>
          <Link href="/marketplace" className="btn mt-8">Browse the marketplace</Link>
        </section>
      </main>
    </>
  );
}
