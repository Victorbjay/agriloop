'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import Navbar from '@/components/layout/Navbar';
import { Texture } from '@/components/brand/Texture';
import { generateListingDescription } from '@/ai/flows/ai-listing-description-generator';
import { aiWasteValorizationSuggestion } from '@/ai/flows/ai-waste-valorization-suggestion';
import { useDoc, useFirebase, useMemoFirebase, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { QUALITY_GRADES, WASTE_CONDITIONS, WASTE_TYPES } from '@/lib/constants';
import { textureFor } from '@/lib/materials';
import type { Listing, UserProfile } from '@/types';

// Photos are stored inside the listing document, which Firestore caps at 1 MB.
const MAX_PHOTO_BYTES = 700 * 1024;

type Suggestions = Awaited<ReturnType<typeof aiWasteValorizationSuggestion>>;

interface Form {
  id: string;
  wasteType: string;
  customType: string;
  condition: Listing['condition'];
  qualityGrade: Listing['qualityGrade'];
  /** null until the seller types, so a sale made meanwhile is not overwritten. */
  quantity: string | null;
  minimum: string;
  price: string;
  address: string;
  description: string;
}

/** An uploaded photo. Older listings stored random stock pictures, which are dropped. */
const isPhoto = (src: string) => /^(data:image\/|https:\/\/)/.test(src) && !src.startsWith('https://picsum.photos/');

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="text-3xl font-extrabold">{title}</h1>
        <div className="mt-6">{children}</div>
      </main>
    </>
  );
}

export default function EditListingPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const { firestore } = useFirebase();
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);

  const listingRef = useMemoFirebase(() => {
    if (!firestore || !id) return null;
    return doc(firestore, 'listings', id);
  }, [firestore, id]);
  const { data: listing, isLoading: listingLoading } = useDoc<Listing>(listingRef);

  const profileRef = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);
  const { isLoading: profileLoading } = useDoc<UserProfile>(profileRef);

  // The hook says "not loading" on the first render, before it subscribes.
  const [watched, setWatched] = useState<object | null>(null);
  useEffect(() => setWatched(listingRef), [listingRef]);

  const [form, setForm] = useState<Form | null>(null);
  /** undefined: unchanged. null: removed. */
  const [newPhoto, setNewPhoto] = useState<string | null | undefined>(undefined);
  const [aiBusy, setAiBusy] = useState<'description' | 'price' | null>(null);
  const [updating, setUpdating] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [error, setError] = useState('');

  // Fill the form once per listing; later snapshots must not undo what the seller typed.
  useEffect(() => {
    if (!listing || listing.id !== id || form?.id === id) return;
    const known = WASTE_TYPES.some((t) => t.value === listing.wasteType && t.value !== 'other');
    setForm({
      id: listing.id,
      wasteType: known ? listing.wasteType : 'other',
      customType: known ? '' : listing.wasteTypeLabel,
      condition: listing.condition,
      qualityGrade: listing.qualityGrade,
      quantity: null,
      minimum: String(listing.moqKg ?? ''),
      price: String(listing.pricePerKg),
      address: listing.locationAddress,
      description: listing.description || '',
    });
    setNewPhoto(undefined);
  }, [listing, id, form?.id]);

  if (isUserLoading || listingLoading || watched !== listingRef || (user && profileLoading)) {
    return (
      <>
        <Navbar />
        <p role="status" className="p-24 text-center">Loading</p>
      </>
    );
  }

  if (!user) {
    return (
      <Notice title="Log in to edit your listings">
        <Link href="/login" className="btn">Log in</Link>
      </Notice>
    );
  }

  if (!listing) {
    return (
      <Notice title="We could not find that listing">
        <Link href="/dashboard" className="btn">Go to your dashboard</Link>
      </Notice>
    );
  }

  if (listing.sellerId !== user.uid) {
    return (
      <Notice title="This is not your listing">
        <Link href="/dashboard" className="btn">Go to your dashboard</Link>
      </Notice>
    );
  }

  if (!form) return <p role="status" className="p-24 text-center">Loading</p>;

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => (f ? { ...f, [key]: value } : f));
  const isOther = form.wasteType === 'other';
  const typeLabel = isOther ? form.customType.trim() : (WASTE_TYPES.find((t) => t.value === form.wasteType)?.label ?? '');
  const quantity = form.quantity ?? String(listing.quantityKg);
  const storedPhoto = (listing.images ?? []).find(isPhoto);
  const photo = newPhoto === undefined ? storedPhoto : newPhoto;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > MAX_PHOTO_BYTES) {
      toast({ variant: 'destructive', title: 'Photo not added', description: 'Choose an image of 700 KB or less.' });
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setNewPhoto(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleAiDescription = async () => {
    if (!typeLabel || !(Number(quantity) > 0)) {
      toast({ title: 'Details needed', description: 'Add the material and quantity first.' });
      return;
    }
    setAiBusy('description');
    try {
      const result = await generateListingDescription({
        wasteType: typeLabel,
        condition: form.condition,
        quantityKg: Number(quantity),
      }, (await user?.getIdToken()) ?? '');
      set('description', result.description);
    } catch {
      toast({ variant: 'destructive', title: 'AI error', description: 'Could not write a description.' });
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiPricing = async () => {
    if (!typeLabel || !form.address.trim() || !(Number(quantity) >= 1)) {
      toast({ title: 'Details needed', description: 'Add the material, quantity and pickup address first.' });
      return;
    }
    setAiBusy('price');
    try {
      setSuggestions(
        await aiWasteValorizationSuggestion({
          wasteTypeLabel: typeLabel,
          condition: form.condition,
          quantityKg: Math.round(Number(quantity)),
          qualityGrade: form.qualityGrade,
          locationAddress: form.address,
          description: form.description,
        }, (await user?.getIdToken()) ?? ''),
      );
    } catch {
      toast({ variant: 'destructive', title: 'AI error', description: 'Could not get a price suggestion.' });
    } finally {
      setAiBusy(null);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listingRef) return;

    const quantityKg = Number(quantity);
    const moqKg = Number(form.minimum);
    const pricePerKg = Number(form.price);
    if (!typeLabel) return setError('Choose the material you are selling.');
    if (!(quantityKg > 0 && moqKg > 0 && pricePerKg > 0)) {
      return setError('Enter a quantity, smallest order and price above zero.');
    }
    if (moqKg > quantityKg) return setError('The smallest order cannot be more than you have.');
    if (!form.address.trim()) return setError('Enter the pickup address.');
    setError('');
    setUpdating(true);

    try {
      await updateDoc(listingRef, {
        wasteType: form.wasteType,
        wasteTypeLabel: typeLabel,
        condition: form.condition,
        quantityKg,
        pricePerKg,
        totalPrice: pricePerKg * quantityKg,
        moqKg,
        qualityGrade: form.qualityGrade,
        locationAddress: form.address.trim(),
        description: form.description,
        images: newPhoto === undefined ? (listing.images ?? []).filter(isPhoto) : newPhoto ? [newPhoto] : [],
        updatedAt: new Date().toISOString(),
      });
      toast({ title: 'Listing updated' });
      router.push('/dashboard');
    } catch {
      setError('We could not save your changes. Check the details and try again.');
      setUpdating(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="mx-auto grid w-full max-w-5xl gap-10 px-4 py-10 lg:grid-cols-[1fr_320px]">
        <form onSubmit={handleUpdate} noValidate className="min-w-0 space-y-5">
          <h1 className="text-4xl font-extrabold">Edit listing</h1>

          {listing.status === 'sold' && (
            <p className="rounded-xl border-2 border-accent p-4">
              This listing is marked sold out, so buyers cannot order it. Saving changes here does not reopen it. To sell more, create a new listing.
            </p>
          )}

          <div>
            <p className="text-sm font-semibold">Photo (optional, up to 700 KB)</p>
            <div className="mt-1 flex flex-wrap gap-3">
              <button type="button" className="btn-quiet" onClick={() => fileInput.current?.click()}>
                {photo ? 'Change photo' : 'Add a photo'}
              </button>
              {photo && (
                <button type="button" className="text-sm underline" onClick={() => setNewPhoto(null)}>Remove photo</button>
              )}
              <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </div>
          </div>

          <label className="block text-sm font-semibold">
            Material
            <select className="field mt-1 font-normal" value={form.wasteType} onChange={(e) => set('wasteType', e.target.value)}>
              {WASTE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          {isOther && (
            <label className="block text-sm font-semibold">
              Name of the material
              <input className="field mt-1 font-normal" maxLength={120} value={form.customType} onChange={(e) => set('customType', e.target.value)} />
            </label>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Condition
              <select className="field mt-1 font-normal" value={form.condition} onChange={(e) => set('condition', e.target.value as Listing['condition'])}>
                {WASTE_CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Quality grade
              <select className="field mt-1 font-normal" value={form.qualityGrade} onChange={(e) => set('qualityGrade', e.target.value as Listing['qualityGrade'])}>
                {QUALITY_GRADES.map((q) => <option key={q.value} value={q.value}>{q.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              How much you have (kg)
              <input type="number" inputMode="decimal" min="0" className="field mt-1 font-normal" value={quantity} onChange={(e) => set('quantity', e.target.value)} />
            </label>
            <label className="block text-sm font-semibold">
              Smallest order (kg)
              <input type="number" inputMode="decimal" min="0" className="field mt-1 font-normal" value={form.minimum} onChange={(e) => set('minimum', e.target.value)} />
            </label>
          </div>

          <label className="block text-sm font-semibold">
            Pickup address
            <input className="field mt-1 font-normal" autoComplete="street-address" value={form.address} onChange={(e) => set('address', e.target.value)} />
          </label>

          <div>
            <label className="block text-sm font-semibold">
              Price per kg (₦)
              <input type="number" inputMode="decimal" min="0" className="field mt-1 font-normal" value={form.price} onChange={(e) => set('price', e.target.value)} />
            </label>
            <button type="button" className="mt-1 text-sm underline disabled:opacity-50" disabled={!!aiBusy} onClick={handleAiPricing}>
              {aiBusy === 'price' ? 'Getting a suggestion' : 'Ask AI for a price suggestion'}
            </button>
            {suggestions && (
              <div role="status" className="mt-3 rounded-xl bg-muted p-4 text-sm">
                <p className="font-semibold">AI suggestion: {suggestions.suggestedPriceRangePerKg} per kg</p>
                <p className="mt-1">{suggestions.marketTrendsSummary}</p>
                <p className="mt-2 font-semibold">Possible uses</p>
                <ul className="list-disc pl-5">
                  {suggestions.valueAddedUses.map((use) => <li key={use}>{use}</li>)}
                </ul>
                <p className="mt-2 text-muted-foreground">This is generated text, not market data. Check it before you rely on it.</p>
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold">
              Notes for buyers
              <textarea className="field mt-1 font-normal" rows={5} value={form.description} onChange={(e) => set('description', e.target.value)} />
            </label>
            <button type="button" className="mt-1 text-sm underline disabled:opacity-50" disabled={!!aiBusy} onClick={handleAiDescription}>
              {aiBusy === 'description' ? 'Writing' : 'Write a new draft with AI'}
            </button>
          </div>

          {error && <p role="alert" className="text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn" disabled={updating}>{updating ? 'Saving' : 'Save changes'}</button>
            <button type="button" className="btn-quiet" onClick={() => router.back()}>Cancel</button>
          </div>
        </form>

        <aside className="self-start overflow-hidden rounded-xl border border-border bg-card" aria-label="Preview">
          {photo ? (
            <div className="relative h-44 w-full">
              <Image src={photo} alt="Listing photo" fill unoptimized className="object-cover" />
            </div>
          ) : (
            <div aria-hidden>
              <Texture material={textureFor(form.wasteType)} seed={listing.id} className="h-44 w-full" />
            </div>
          )}
          <p className="break-words p-4 font-headline text-lg font-bold">{typeLabel || 'Your material'}</p>
        </aside>
      </main>
    </>
  );
}
