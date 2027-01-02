"use client";

import { useState, useMemo } from 'react';
import { collection, query, where } from 'firebase/firestore';
import Navbar from '@/components/layout/Navbar';
import ListingCard from '@/components/marketplace/ListingCard';
import FilterPanel from '@/components/marketplace/FilterPanel';
import MapView from '@/components/marketplace/MapView';
import { useCollection, useMemoFirebase, useFirebase } from '@/firebase';
import { WASTE_TYPES } from '@/lib/constants';
import type { Listing, WasteType } from '@/types';

const KNOWN_TYPES = WASTE_TYPES.map((t) => t.value).filter((v) => v !== 'other');

export default function MarketplacePage() {
  const { firestore } = useFirebase();
  const [viewMode, setViewMode] = useState<'grid' | 'map'>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<WasteType[]>([]);
  const [selectedConditions, setSelectedConditions] = useState<string[]>([]);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Simplified query: remove orderBy to avoid index requirements for prototype
  const activeListingsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(
      collection(firestore, 'listings'),
      where('status', '==', 'active')
    );
  }, [firestore]);

  const { data: listings, isLoading, error } = useCollection<Listing>(activeListingsQuery);
  // `data` is still null on the first render, before the hook has started loading.
  const pending = isLoading || (!listings && !error);

  // Client-side filtering and sorting
  const filteredListings = useMemo(() => {
    if (!listings) return [];
    const search = searchQuery.trim().toLowerCase();

    return listings
      // A listing without a price or quantity cannot be bought.
      .filter((l) => Number(l.pricePerKg) > 0 && Number(l.quantityKg) > 0)
      .filter((l) => {
        const matchesSearch = !search ||
          [l.wasteTypeLabel, l.locationAddress, l.description, l.sellerName]
            .some((text) => text?.toLowerCase().includes(search));

        // Custom materials are stored under their own name, so "other" means anything not listed.
        const matchesType = selectedTypes.length === 0 ||
          selectedTypes.includes(l.wasteType) ||
          (selectedTypes.includes('other') && !KNOWN_TYPES.includes(l.wasteType));
        const matchesCondition = selectedConditions.length === 0 || selectedConditions.includes(l.condition);
        const matchesPrice = maxPrice === null || l.pricePerKg <= maxPrice;

        return matchesSearch && matchesType && matchesCondition && matchesPrice;
      })
      // Sort client-side by createdAt descending
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [listings, searchQuery, selectedTypes, selectedConditions, maxPrice]);

  const filterCount = selectedTypes.length + selectedConditions.length + (maxPrice === null ? 0 : 1);
  const filtering = filterCount > 0 || searchQuery.trim() !== '';

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedTypes([]);
    setSelectedConditions([]);
    setMaxPrice(null);
  };

  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-4xl font-extrabold">Marketplace</h1>
          <div role="group" aria-label="View" className="flex gap-2">
            {(['grid', 'map'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={viewMode === mode}
                onClick={() => setViewMode(mode)}
                className="rounded-full border border-input px-4 py-1.5 text-sm font-semibold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              >
                {mode === 'grid' ? 'Grid' : 'Map'}
              </button>
            ))}
          </div>
        </div>

        <label className="mt-6 block max-w-xl text-sm font-semibold">
          Search
          <input
            type="search"
            className="field mt-1 font-normal"
            placeholder="Material, place or seller"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>

        <button
          type="button"
          className="btn-quiet mt-3 w-full lg:hidden"
          aria-expanded={filtersOpen}
          aria-controls="marketplace-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          {filtersOpen ? 'Hide filters' : 'Show filters'}
          {filterCount > 0 && ` (${filterCount} on)`}
        </button>

        <div className="mt-6 grid gap-8 lg:grid-cols-[220px_1fr]">
          <aside id="marketplace-filters" aria-label="Filters" className={filtersOpen ? 'block' : 'hidden lg:block'}>
            <FilterPanel
              selectedTypes={selectedTypes}
              onTypeChange={setSelectedTypes}
              selectedConditions={selectedConditions}
              onConditionChange={setSelectedConditions}
              maxPrice={maxPrice}
              onPriceChange={setMaxPrice}
            />
          </aside>

          <div className="min-w-0">
            {pending ? (
              <p role="status" className="py-16 text-center text-muted-foreground">Loading listings</p>
            ) : error ? (
              <div role="alert" className="rounded-2xl border border-dashed border-input p-10 text-center">
                <p className="font-headline text-xl font-bold">Could not load listings</p>
                <p className="mt-2 text-muted-foreground">Check your connection and reload the page.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground" aria-live="polite">
                    {filteredListings.length} {filteredListings.length === 1 ? 'listing' : 'listings'}
                  </p>
                  {filtering && filteredListings.length > 0 && (
                    <button type="button" className="text-sm font-semibold underline underline-offset-4" onClick={clearFilters}>
                      Clear filters
                    </button>
                  )}
                </div>

                {filteredListings.length === 0 ? (
                  <div className="mt-3 rounded-2xl border border-dashed border-input p-10 text-center">
                    <p className="font-headline text-xl font-bold">
                      {filtering ? 'Nothing matches that' : 'No listings yet'}
                    </p>
                    {filtering && (
                      <button type="button" className="btn-quiet mt-4" onClick={clearFilters}>Clear filters</button>
                    )}
                  </div>
                ) : viewMode === 'grid' ? (
                  <ul className="mt-3 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredListings.map((listing) => (
                      <li key={listing.id}>
                        <ListingCard listing={listing} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mt-3">
                    <MapView listings={filteredListings} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
