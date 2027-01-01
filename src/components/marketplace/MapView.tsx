"use client";

import Link from 'next/link';
import { useState } from 'react';
import ListingImage from '@/components/marketplace/ListingImage';
import { naira, weight } from '@/lib/materials';
import type { Listing } from '@/types';

export default function MapView({ listings }: { listings: Listing[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Looked up by ID so a filtered-out or updated listing is never shown stale.
  const selected = listings.find((l) => l.id === selectedId);

  return (
    <div>
      <p className="text-sm text-muted-foreground">
        This is not a geographic map yet, so pins are not placed by location. Pick one to see where it is.
      </p>

      <ul
        className="mt-3 flex min-h-[320px] flex-wrap content-center items-center justify-center gap-4 rounded-2xl border border-border bg-muted p-4 sm:p-8"
        style={{ backgroundImage: 'radial-gradient(hsl(var(--input)) 1px, transparent 1px)', backgroundSize: '20px 20px' }}
      >
        {listings.map((listing) => (
          <li key={listing.id}>
            <button
              type="button"
              aria-pressed={listing.id === selectedId}
              aria-label={`${listing.wasteTypeLabel}, ${naira(listing.pricePerKg)} per kg, ${listing.locationAddress}`}
              onClick={() => setSelectedId(listing.id)}
              className="rounded-full border border-input bg-card px-3 py-1.5 text-sm font-semibold tabular-nums aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {naira(listing.pricePerKg)}/kg
            </button>
          </li>
        ))}
      </ul>

      <div aria-live="polite">
        {selected && (
          <div className="mt-4 flex flex-col overflow-hidden rounded-xl border border-border bg-card sm:flex-row">
            <ListingImage listing={selected} className="h-40 w-full shrink-0 sm:h-auto sm:w-48" />
            <div className="min-w-0 flex-1 break-words p-4">
              <h2 className="text-lg font-bold">{selected.wasteTypeLabel}</h2>
              <p className="text-sm text-muted-foreground">{selected.locationAddress}</p>
              <p className="mt-2 text-sm font-semibold">
                {naira(selected.pricePerKg)}/kg, {weight(selected.quantityKg)} available
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Link href={`/marketplace/${selected.id}`} className="btn">View listing</Link>
                <button type="button" className="btn-quiet" onClick={() => setSelectedId(null)}>Close</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
