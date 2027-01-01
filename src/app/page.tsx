'use client';

import Link from 'next/link';
import { useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import { Texture } from '@/components/brand/Texture';
import { MATERIALS, materialById, naira, weight, type MaterialId } from '@/lib/materials';

const STEPS = [
  ['The farmer lists it', 'What it is, how much there is, the smallest order and a price per kilogram.'],
  ['A buyer pays', 'Payment goes through Paystack. One checkout can cover lots from several sellers.'],
  ['The seller gets it ready', 'They confirm the order, then say when it can be collected.'],
  ['The buyer confirms receipt', 'The order is completed when the buyer says the material arrived.'],
];

export default function Home() {
  const [id, setId] = useState<MaterialId>('cassava_peels');
  const [kg, setKg] = useState(4000);
  const material = materialById(id);

  return (
    <>
      <Navbar />
      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-12 lg:grid-cols-[1fr_1.05fr] lg:py-20">
          <div className="space-y-6 self-center">
            <h1 className="text-5xl font-extrabold leading-[1.02] sm:text-6xl">Sell what is left after harvest</h1>
            <p className="max-w-md text-lg text-muted-foreground">
              Peels, husks and shells that are usually burned or dumped are fuel, feed and fertiliser to someone else. AgriLoop puts the two in touch.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/marketplace" className="btn">Browse the marketplace</Link>
              <Link href="/listing/create" className="btn-quiet">List your by-product</Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-card">
            <Texture material={id} className="h-48 w-full sm:h-64" />
            <div className="space-y-5 p-5 sm:p-6">
              <h2 className="text-xl font-bold">What is your pile worth?</h2>
              <div className="flex flex-wrap gap-2">
                {MATERIALS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={m.id === id}
                    onClick={() => setId(m.id)}
                    className="rounded-full border border-input px-3 py-1.5 text-sm aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                  >
                    {m.name}
                  </button>
                ))}
              </div>
              <label className="block text-sm font-semibold">
                How much do you have? {weight(kg)}
                <input type="range" min={500} max={30000} step={500} value={kg} onChange={(e) => setKg(Number(e.target.value))} className="mt-2 w-full" />
              </label>
              <div aria-live="polite" className="border-t border-border pt-4">
                <p className="font-headline text-5xl font-extrabold tabular-nums text-primary">{naira(kg * material.pricePerKg)}</p>
                <p className="mt-1 text-muted-foreground">
                  at an example price of {naira(material.pricePerKg)} per kg. You set your own price. Buyers use it for {material.usedFor}.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12">
          <h2 className="text-3xl font-extrabold">How a sale goes</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-4">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="border-t-4 border-accent pt-4">
                <p className="font-headline text-3xl font-extrabold text-primary">{i + 1}</p>
                <h3 className="mt-2 text-lg font-bold">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
    </>
  );
}
