'use client';

import Link from 'next/link';
import { useState } from 'react';
import Navbar from '@/components/layout/Navbar';
import { Heap } from '@/components/brand/Heap';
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
        <section className="overflow-hidden bg-earth text-white">
          <div className="mx-auto max-w-6xl px-4 pt-8 lg:pt-10">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <h1 className="max-w-xl text-5xl font-extrabold leading-[1.02] sm:text-6xl">Sell what is left after harvest</h1>
                <p className="mt-4 max-w-lg text-lg text-white/90">
                  Your peels, husks and shells are fuel, feed and fertiliser to someone else. Pile it up and see.
                </p>
              </div>
              <div aria-live="polite" className="lg:text-right">
                <p className="font-headline text-5xl font-extrabold tabular-nums text-accent sm:text-6xl">{naira(kg * material.pricePerKg)}</p>
                <p className="mt-1 text-white/90">
                  {weight(kg)} of {material.name.toLowerCase()} at {naira(material.pricePerKg)} a kg, an example price
                </p>
              </div>
            </div>
            <Heap material={id} kg={kg} className="-ml-[30%] -mt-6 w-[160%] max-w-none sm:ml-0 sm:mt-4 sm:h-[300px] sm:w-full lg:-mt-10 lg:h-[350px]" />
          </div>

          <div className="border-t-4 border-earth-deep bg-earth-deep">
            <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
              <label className="block font-semibold">
                How much do you have? {weight(kg)}, about {Math.round(kg / 50).toLocaleString('en-NG')} sacks
                <input type="range" min={500} max={30000} step={500} value={kg} onChange={(e) => setKg(Number(e.target.value))} className="mt-3 block w-full accent-accent" />
              </label>
              <div role="group" aria-label="Material" className="flex flex-wrap gap-2">
                {MATERIALS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={m.id === id}
                    onClick={() => setId(m.id)}
                    className="flex items-center gap-2 rounded-full border border-white/40 py-1.5 pl-2 pr-3.5 text-sm hover:border-white aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-earth-deep"
                  >
                    <span aria-hidden className="h-4 w-4 rounded-full border border-white/60" style={{ background: m.tones[2] }} />
                    {m.name}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <p className="text-white/90">Buyers use {material.name.toLowerCase()} for {material.usedFor}. You set your own price.</p>
                <div className="flex flex-wrap gap-3">
                  <Link href="/listing/create" className="btn-quiet border-white bg-white text-earth-deep">List your by-product</Link>
                  <Link href="/marketplace" className="btn-quiet border-white/60 bg-transparent text-white hover:bg-white/10">Browse the marketplace</Link>
                </div>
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
