import Image from 'next/image';
import { Texture } from '@/components/brand/Texture';
import { textureFor } from '@/lib/materials';
import { cn } from '@/lib/utils';
import type { Listing } from '@/types';

/**
 * The seller's photo, or a drawn texture when there is none. Older listings had a
 * random picsum.photos URL saved in `images`; that is not a photo of the material.
 */
export default function ListingImage({ listing, className }: { listing: Listing; className?: string }) {
  const photo = listing.images?.[0];

  if (photo && !photo.startsWith('https://picsum.photos/')) {
    return (
      <div className={cn('relative overflow-hidden bg-muted', className)}>
        <Image src={photo} alt={`Photo of ${listing.wasteTypeLabel}`} fill unoptimized className="object-cover" />
      </div>
    );
  }

  // Decorative: the material is always named in text beside it.
  return (
    <div aria-hidden="true" className={cn('overflow-hidden', className)}>
      <Texture material={textureFor(listing.wasteType)} seed={listing.id} className="h-full w-full" />
    </div>
  );
}
