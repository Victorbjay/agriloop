"use client";

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { doc } from 'firebase/firestore';
import Navbar from '@/components/layout/Navbar';
import ListingImage from '@/components/marketplace/ListingImage';
import { useCart } from '@/context/cart-context';
import { useDoc, useFirebase, useUser } from '@/firebase';
import { useMemoFirebase } from '@/firebase/provider';
import { QUALITY_GRADES, WASTE_CONDITIONS } from '@/lib/constants';
import { MATERIALS, naira } from '@/lib/materials';
import type { Listing, UserProfile } from '@/types';

/** Exact figures: rounding to tonnes would misstate the order limits. */
const kilos = (n: number) => `${n.toLocaleString('en-NG')} kg`;

function Buy({ listing }: { listing: Listing }) {
  const { user, isUserLoading } = useUser();
  const { items, addToCart } = useCart();
  const router = useRouter();
  // null until the buyer types, so live listing updates do not overwrite their choice.
  const [typed, setTyped] = useState<string | null>(null);

  const inCart = items.find((item) => item.id === listing.id);
  const min = Math.max(listing.moqKg || 0, 1);
  const max = listing.quantityKg;

  if (user?.uid === listing.sellerId) {
    return (
      <div className="rounded-xl bg-muted p-5">
        <p>This is your own listing, so you cannot order from it.</p>
        <Link href={`/listing/edit/${listing.id}`} className="btn-quiet mt-4">Edit listing</Link>
      </div>
    );
  }
  if (listing.status !== 'active' || max < min) {
    return (
      <p className="rounded-xl bg-muted p-5">
        {listing.status === 'sold' || max < min ? 'This listing is sold out.' : 'This listing is not available to order.'}
      </p>
    );
  }

  const text = typed ?? String(inCart?.quantity ?? min);
  const kg = Number(text);
  const valid = Number.isFinite(kg) && kg >= min && kg <= max;
  const disabled = !valid || isUserLoading;

  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <label className="block text-sm font-semibold">
        Quantity in kilograms
        <input
          type="number"
          inputMode="decimal"
          className="field mt-1 text-lg"
          min={min}
          max={max}
          value={text}
          aria-invalid={!valid}
          aria-describedby="quantity-limits"
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      <input
        type="range"
        aria-label="Quantity in kilograms, slider"
        className="w-full"
        min={min}
        max={max}
        value={valid ? kg : min}
        onChange={(e) => setTyped(e.target.value)}
      />
      <p id="quantity-limits" aria-live="polite" className={valid ? 'text-sm text-muted-foreground' : 'text-sm text-destructive'}>
        Order between {kilos(min)} and {kilos(max)}.
      </p>
      <p className="flex flex-wrap items-baseline justify-between gap-2">
        <span>Total</span>
        <span className="font-headline text-3xl font-extrabold tabular-nums">{naira(valid ? kg * listing.pricePerKg : 0)}</span>
      </p>
      <button type="button" className="btn w-full" disabled={disabled} onClick={() => addToCart(listing, kg)}>
        {inCart ? 'Update cart' : 'Add to cart'}
      </button>
      <button
        type="button"
        className="btn-quiet w-full"
        disabled={disabled}
        onClick={() => {
          addToCart(listing, kg);
          router.push('/cart');
        }}
      >
        Buy now
      </button>
      {inCart && (
        <p role="status" className="text-sm">
          {kilos(inCart.quantity)} in your cart. <Link href="/cart" className="font-semibold underline">Go to cart</Link>
        </p>
      )}
    </div>
  );
}

function Message({ title }: { title: string }) {
  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold">{title}</h1>
        <Link href="/marketplace" className="btn mt-6">Back to the marketplace</Link>
      </main>
    </>
  );
}

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { firestore } = useFirebase();

  const listingRef = useMemoFirebase(() => {
    if (!firestore || !id) return null;
    return doc(firestore, 'listings', id);
  }, [firestore, id]);

  const { data: listing, isLoading, error } = useDoc<Listing>(listingRef);

  const sellerRef = useMemoFirebase(() => {
    if (!firestore || !listing?.sellerId) return null;
    return doc(firestore, 'users', listing.sellerId);
  }, [firestore, listing?.sellerId]);

  const { data: sellerProfile } = useDoc<UserProfile>(sellerRef);

  // useDoc reports "not loading, no data" on the first render; that is not "not found".
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted || isLoading) return <Message title="Loading" />;
  if (error) return <Message title="Could not load this listing" />;
  if (!listing) return <Message title="That listing was not found" />;

  const material = MATERIALS.find((m) => m.id === listing.wasteType);
  const condition = WASTE_CONDITIONS.find((c) => c.value === listing.condition)?.label ?? listing.condition;
  const grade = QUALITY_GRADES.find((g) => g.value === listing.qualityGrade)?.label ?? listing.qualityGrade;
  const listed = new Date(listing.createdAt);
  const badge = listing.sellerBadge && listing.sellerBadge !== 'none'
    ? `${listing.sellerBadge.charAt(0).toUpperCase()}${listing.sellerBadge.slice(1)} seller`
    : null;
  // Only what the server has recorded about this seller.
  const checks = [
    sellerProfile?.ninVerified && 'NIN verified',
    sellerProfile?.cacVerified && 'CAC registration verified',
  ].filter(Boolean);

  const facts: [string, string][] = [
    ['Price', `${naira(listing.pricePerKg)}/kg`],
    ['Available', kilos(listing.quantityKg)],
    ['Smallest order', kilos(listing.moqKg)],
    ['Condition', condition],
    ['Quality grade', grade],
    ['Listed', Number.isNaN(listed.getTime()) ? 'Unknown' : listed.toLocaleDateString('en-NG', { dateStyle: 'medium' })],
  ];

  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Link href="/marketplace" className="text-sm font-semibold underline underline-offset-4">Back to the marketplace</Link>
        <div className="mt-5 grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="min-w-0 break-words">
            <ListingImage listing={listing} className="h-64 w-full rounded-2xl sm:h-80" />
            <h1 className="mt-6 text-4xl font-extrabold">{listing.wasteTypeLabel}</h1>
            <p className="mt-1 text-muted-foreground">{listing.locationAddress}</p>
            {listing.description && <p className="mt-4 max-w-xl whitespace-pre-line text-lg">{listing.description}</p>}

            <dl className="mt-6 grid max-w-xl grid-cols-2 gap-4 border-y border-border py-5 sm:grid-cols-3">
              {facts.map(([term, value]) => (
                <div key={term}>
                  <dt className="text-sm text-muted-foreground">{term}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>

            <h2 className="mt-8 text-xl font-bold">Seller</h2>
            <p className="mt-2 font-semibold">{listing.sellerName}</p>
            {(badge || checks.length > 0) && (
              <p className="text-sm text-muted-foreground">{[badge, ...checks].filter(Boolean).join(', ')}</p>
            )}

            <h2 className="mt-8 text-xl font-bold">Collection</h2>
            <p className="mt-2 max-w-xl">
              You collect from the seller. After you pay, they confirm the order and say when it can be collected.
            </p>

            {material && (
              <>
                <h2 className="mt-8 text-xl font-bold">What buyers do with it</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {material.uses.map((use) => <li key={use}>{use}</li>)}
                </ul>
              </>
            )}
          </div>
          <div className="lg:sticky lg:top-20 lg:self-start">
            <Buy key={listing.id} listing={listing} />
          </div>
        </div>
      </main>
    </>
  );
}
