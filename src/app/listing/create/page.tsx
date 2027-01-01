'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { collection, doc, setDoc } from 'firebase/firestore';
import Navbar from '@/components/layout/Navbar';
import { Texture } from '@/components/brand/Texture';
import { generateListingDescription } from '@/ai/flows/ai-listing-description-generator';
import { aiWasteValorizationSuggestion } from '@/ai/flows/ai-waste-valorization-suggestion';
import { useDoc, useFirebase, useMemoFirebase, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { QUALITY_GRADES, WASTE_CONDITIONS, WASTE_TYPES } from '@/lib/constants';
import { materialById, textureFor } from '@/lib/materials';
import type { Listing, UserProfile } from '@/types';

// Photos are stored inside the listing document, which Firestore caps at 1 MB.
const MAX_PHOTO_BYTES = 700 * 1024;

type Suggestions = Awaited<ReturnType<typeof aiWasteValorizationSuggestion>>;

export default function CreateListingPage() {
  const { toast } = useToast();
  const { firestore } = useFirebase();
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);

  const profileRef = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);
  const { data: profile, isLoading: profileLoading } = useDoc<UserProfile>(profileRef);
  // The hook says "not loading" on the first render, before it subscribes.
  const [watched, setWatched] = useState<object | null>(null);
  useEffect(() => setWatched(profileRef), [profileRef]);

  const [aiBusy, setAiBusy] = useState<'description' | 'price' | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [wasteType, setWasteType] = useState('');
  const [customType, setCustomType] = useState('');
  const [condition, setCondition] = useState<Listing['condition']>('dried');
  const [qualityGrade, setQualityGrade] = useState<Listing['qualityGrade']>('standard');
  const [quantity, setQuantity] = useState('');
  const [minimum, setMinimum] = useState('100');
  const [price, setPrice] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [error, setError] = useState('');

  const isOther = wasteType === 'other';
  const effectiveType = isOther ? customType.trim() : wasteType;
  const typeLabel = isOther ? customType.trim() : (WASTE_TYPES.find((t) => t.value === wasteType)?.label ?? '');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > MAX_PHOTO_BYTES) {
      toast({ variant: 'destructive', title: 'Photo not added', description: 'Choose an image of 700 KB or less.' });
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setPhoto(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleAiDescription = async () => {
    if (!typeLabel || !(Number(quantity) > 0)) {
      toast({ title: 'Details needed', description: 'Add the material and quantity first.' });
      return;
    }
    setAiBusy('description');
    try {
      const result = await generateListingDescription({ wasteType: typeLabel, condition, quantityKg: Number(quantity) }, (await user?.getIdToken()) ?? '');
      setDescription(result.description);
    } catch {
      toast({ variant: 'destructive', title: 'AI error', description: 'Could not write a description.' });
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiPricing = async () => {
    if (!typeLabel || !address.trim() || !(Number(quantity) >= 1)) {
      toast({ title: 'Details needed', description: 'Add the material, quantity and pickup address first.' });
      return;
    }
    setAiBusy('price');
    try {
      setSuggestions(
        await aiWasteValorizationSuggestion({
          wasteTypeLabel: typeLabel,
          condition,
          quantityKg: Math.round(Number(quantity)),
          qualityGrade,
          locationAddress: address,
          description,
        }, (await user?.getIdToken()) ?? ''),
      );
    } catch {
      toast({ variant: 'destructive', title: 'AI error', description: 'Could not get a price suggestion.' });
    } finally {
      setAiBusy(null);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const quantityKg = Number(quantity);
    const moqKg = Number(minimum);
    const pricePerKg = Number(price);
    if (!effectiveType) return setError('Choose the material you are selling.');
    if (!(quantityKg > 0 && moqKg > 0 && pricePerKg > 0)) {
      return setError('Enter a quantity, smallest order and price above zero.');
    }
    if (moqKg > quantityKg) return setError('The smallest order cannot be more than you have.');
    if (!address.trim()) return setError('Enter the pickup address.');
    setError('');
    setPublishing(true);

    const newListing = doc(collection(firestore, 'listings'));
    const now = new Date().toISOString();
    try {
      await setDoc(newListing, {
        id: newListing.id,
        sellerId: user.uid,
        // Public, so never derived from the email address.
        sellerName:
          profile?.businessName || [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || 'AgriLoop seller',
        sellerBadge: profile?.badge || 'none',
        wasteType: effectiveType,
        wasteTypeLabel: typeLabel,
        condition,
        quantityKg,
        pricePerKg,
        totalPrice: pricePerKg * quantityKg,
        moqKg,
        qualityGrade,
        availableFrom: now,
        locationAddress: address.trim(),
        locationLatitude: 6.5244,
        locationLongitude: 3.3792,
        locationGeohash: 's1',
        description,
        images: photo ? [photo] : [],
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
      toast({ title: 'Listing published', description: 'Buyers can now see it on the marketplace.' });
      router.push('/dashboard');
    } catch {
      setError('We could not publish the listing. Check the details and try again.');
      setPublishing(false);
    }
  };

  if (isUserLoading || (user && (profileLoading || watched !== profileRef))) {
    return (
      <>
        <Navbar />
        <p role="status" className="p-24 text-center">Loading</p>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <Navbar />
        <main className="mx-auto max-w-xl px-4 py-24 text-center">
          <h1 className="text-3xl font-extrabold">Log in to list a by-product</h1>
          <Link href="/login" className="btn mt-6">Log in</Link>
        </main>
      </>
    );
  }

  if (profile && profile.role !== 'seller') {
    return (
      <>
        <Navbar />
        <main className="mx-auto max-w-xl px-4 py-24 text-center">
          <h1 className="text-3xl font-extrabold">You need a seller account</h1>
          <p className="mt-2 text-muted-foreground">
            You are signed up as a buyer. You can switch to a seller account under Settings on your dashboard.
          </p>
          <Link href="/dashboard" className="btn mt-6">Go to your dashboard</Link>
        </main>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <main className="mx-auto grid w-full max-w-5xl gap-10 px-4 py-10 lg:grid-cols-[1fr_320px]">
        <form onSubmit={handlePublish} noValidate className="min-w-0 space-y-5">
          <h1 className="text-4xl font-extrabold">List a by-product</h1>

          <div>
            <p className="text-sm font-semibold">Photo (optional, up to 700 KB)</p>
            <div className="mt-1 flex flex-wrap gap-3">
              <button type="button" className="btn-quiet" onClick={() => fileInput.current?.click()}>
                {photo ? 'Change photo' : 'Add a photo'}
              </button>
              {photo && (
                <button type="button" className="text-sm underline" onClick={() => setPhoto(null)}>Remove photo</button>
              )}
              <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
            </div>
          </div>

          <label className="block text-sm font-semibold">
            Material
            <select className="field mt-1 font-normal" value={wasteType} onChange={(e) => setWasteType(e.target.value)}>
              <option value="" disabled>Choose a material</option>
              {WASTE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          {isOther && (
            <label className="block text-sm font-semibold">
              Name of the material
              <input className="field mt-1 font-normal" maxLength={120} value={customType} onChange={(e) => setCustomType(e.target.value)} placeholder="Groundnut shells" />
            </label>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Condition
              <select className="field mt-1 font-normal" value={condition} onChange={(e) => setCondition(e.target.value as Listing['condition'])}>
                {WASTE_CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Quality grade
              <select className="field mt-1 font-normal" value={qualityGrade} onChange={(e) => setQualityGrade(e.target.value as Listing['qualityGrade'])}>
                {QUALITY_GRADES.map((q) => <option key={q.value} value={q.value}>{q.label}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              How much you have (kg)
              <input type="number" inputMode="decimal" min="0" className="field mt-1 font-normal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </label>
            <label className="block text-sm font-semibold">
              Smallest order (kg)
              <input type="number" inputMode="decimal" min="0" className="field mt-1 font-normal" value={minimum} onChange={(e) => setMinimum(e.target.value)} />
            </label>
          </div>

          <label className="block text-sm font-semibold">
            Pickup address
            <input className="field mt-1 font-normal" autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} />
          </label>

          <div>
            <label className="block text-sm font-semibold">
              Price per kg (₦)
              <input type="number" inputMode="decimal" min="0" className="field mt-1 font-normal" value={price} onChange={(e) => setPrice(e.target.value)} />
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
              <textarea className="field mt-1 font-normal" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="How it is stored, when it can be collected" />
            </label>
            <button type="button" className="mt-1 text-sm underline disabled:opacity-50" disabled={!!aiBusy} onClick={handleAiDescription}>
              {aiBusy === 'description' ? 'Writing' : 'Write a draft with AI'}
            </button>
          </div>

          {error && <p role="alert" className="text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn" disabled={publishing}>{publishing ? 'Publishing' : 'Publish listing'}</button>
            <button type="button" className="btn-quiet" onClick={() => router.back()}>Cancel</button>
          </div>
        </form>

        <aside className="self-start overflow-hidden rounded-xl border border-border bg-card" aria-label="Preview">
          {photo ? (
            <div className="relative h-44 w-full">
              <Image src={photo} alt="Your photo" fill unoptimized className="object-cover" />
            </div>
          ) : (
            <div aria-hidden>
              <Texture material={textureFor(wasteType)} className="h-44 w-full" />
            </div>
          )}
          <div className="space-y-1 p-4">
            <p className="break-words font-headline text-lg font-bold">{typeLabel || 'Your material'}</p>
            <p className="text-sm text-muted-foreground">
              {wasteType && !isOther
                ? `Buyers use it for ${materialById(wasteType).usedFor}.`
                : 'Without a photo, buyers see a drawing.'}
            </p>
          </div>
        </aside>
      </main>
    </>
  );
}
