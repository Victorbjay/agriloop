"use client";

import Link from 'next/link';
import ListingImage from '@/components/marketplace/ListingImage';
import { useUser } from '@/firebase';
import { WASTE_CONDITIONS } from '@/lib/constants';
import { naira, weight } from '@/lib/materials';
import type { Listing } from '@/types';

export default function ListingCard({ listing }: { listing: Listing }) {
  const { user } = useUser();
  const mine = user?.uid === listing.sellerId;
  const condition = WASTE_CONDITIONS.find((c) => c.value === listing.condition)?.label ?? listing.condition;
  const badge = listing.sellerBadge === 'silver' ? 'Silver seller' : listing.sellerBadge === 'gold' ? 'Gold seller' : null;

  return (
    <Link href={`/marketplace/${listing.id}`} className="block h-full overflow-hidden rounded-xl border border-border bg-card hover:border-primary">
      <ListingImage listing={listing} className="h-40 w-full" />
      <div className="break-words p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 className="min-w-0 text-lg font-bold">{listing.wasteTypeLabel}</h2>
          <p className="whitespace-nowrap font-semibold tabular-nums text-primary">{naira(listing.pricePerKg)}/kg</p>
        </div>
        <p className="mt-1 text-sm">
          {listing.sellerName}
          {mine ? ' (your listing)' : badge ? `, ${badge.toLowerCase()}` : ''}
        </p>
        <p className="line-clamp-2 text-sm text-muted-foreground">{listing.locationAddress}</p>
        <p className="mt-3 text-sm font-semibold">
          {weight(listing.quantityKg)} available, from {weight(listing.moqKg)}
        </p>
        <p className="text-sm text-muted-foreground">Condition: {condition}</p>
      </div>
    </Link>
  );
}
