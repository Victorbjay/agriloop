'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { deleteUser } from 'firebase/auth';
import { collection, doc, limit, query, updateDoc, where } from 'firebase/firestore';
import Navbar from '@/components/layout/Navbar';
import { Texture } from '@/components/brand/Texture';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useCollection, useDoc, useFirebase, useMemoFirebase, useUser } from '@/firebase';
import { deleteDocumentNonBlocking } from '@/firebase/non-blocking-updates';
import { useToast } from '@/hooks/use-toast';
import { naira, textureFor, weight } from '@/lib/materials';
import type { Listing, Order, OrderStatus, UserProfile } from '@/types';

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Waiting for payment',
  payment_held: 'Paid, waiting for the seller',
  seller_confirmed: 'Confirmed by the seller',
  ready_for_pickup: 'Ready for pickup',
  completed: 'Completed',
  cancelled: 'Cancelled',
  disputed: 'Disputed',
};

const TAB =
  'rounded-full border border-input px-3 py-1.5 data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground';

/**
 * True until the Firestore hook has answered for this exact target. The hooks
 * report "not loading, no data" on the first render, before they subscribe.
 */
function usePending(target: object | null, isLoading: boolean) {
  const [watched, setWatched] = useState<object | null>(null);
  useEffect(() => setWatched(target), [target]);
  return isLoading || watched !== target;
}

/** An uploaded photo, if there is one. Older listings stored random stock pictures. */
const photoOf = (images?: string[]) =>
  images?.find((src) => /^(data:image\/|https:\/\/)/.test(src) && !src.startsWith('https://picsum.photos/'));

function Thumb({ images, wasteType, seed }: { images?: string[]; wasteType: string; seed: string }) {
  const photo = photoOf(images);
  return (
    <div aria-hidden className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg">
      {photo ? (
        <Image src={photo} alt="" fill unoptimized className="object-cover" />
      ) : (
        <Texture material={textureFor(wasteType)} seed={seed} className="h-full w-full" />
      )}
    </div>
  );
}

function OrderList({
  orders,
  pending,
  failed,
  party,
  empty,
}: {
  orders: Order[] | null;
  pending: boolean;
  failed: boolean;
  party: 'buyerName' | 'sellerName';
  empty: React.ReactNode;
}) {
  if (pending) return <p role="status" className="py-8 text-center">Loading orders</p>;
  if (failed) return <p role="alert" className="py-8 text-center text-destructive">We could not load your orders. Refresh the page to try again.</p>;
  if (!orders?.length) return <div className="rounded-xl border border-dashed border-input p-8 text-center">{empty}</div>;

  return (
    <ul className="divide-y divide-border border-y border-border">
      {[...orders]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((order) => (
          <li key={order.id}>
            <Link href={`/orders/${order.id}`} className="flex items-start gap-3 py-4 hover:bg-muted sm:gap-4">
              <Thumb images={order.listingSnapshotImages} wasteType={order.listingSnapshotWasteType} seed={order.listingId} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {weight(order.quantityKg)} of {order.listingSnapshotWasteTypeLabel}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {party === 'buyerName' ? 'Buyer' : 'Seller'}: {order[party]}
                </span>
                <span className="block break-all text-sm text-muted-foreground">{order.id}</span>
                <span className="block text-sm font-semibold text-primary">{STATUS_LABEL[order.status]}</span>
              </span>
              <span className="font-semibold tabular-nums">{naira(order.totalAmount)}</span>
            </Link>
          </li>
        ))}
    </ul>
  );
}

export default function DashboardPage() {
  const { user, isUserLoading } = useUser();
  const { firestore, auth } = useFirebase();
  const { toast } = useToast();
  const router = useRouter();
  const [switchingRole, setSwitchingRole] = useState(false);
  const [tab, setTab] = useState<string | null>(null);

  const profileRef = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return doc(firestore, 'users', user.uid);
  }, [firestore, user]);
  const { data: profile, isLoading: profileLoading } = useDoc<UserProfile>(profileRef);
  const profilePending = usePending(profileRef, profileLoading);

  // Listings and sales are only relevant to sellers.
  const userListingsQuery = useMemoFirebase(() => {
    if (!firestore || !user || profile?.role !== 'seller') return null;
    return query(collection(firestore, 'listings'), where('sellerId', '==', user.uid), limit(20));
  }, [firestore, user, profile?.role]);
  const { data: listings, isLoading: listingsLoading, error: listingsError } = useCollection<Listing>(userListingsQuery);
  const listingsPending = usePending(userListingsQuery, listingsLoading);

  const salesQuery = useMemoFirebase(() => {
    if (!firestore || !user || profile?.role !== 'seller') return null;
    return query(collection(firestore, 'orders'), where('sellerId', '==', user.uid), limit(20));
  }, [firestore, user, profile?.role]);
  const { data: sales, isLoading: salesLoading, error: salesError } = useCollection<Order>(salesQuery);
  const salesPending = usePending(salesQuery, salesLoading);

  const purchasesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'orders'), where('buyerId', '==', user.uid), limit(20));
  }, [firestore, user]);
  const { data: purchases, isLoading: purchasesLoading, error: purchasesError } = useCollection<Order>(purchasesQuery);
  const purchasesPending = usePending(purchasesQuery, purchasesLoading);

  const handleDeleteAccount = async () => {
    if (!auth.currentUser) return;
    try {
      await deleteUser(auth.currentUser);
      toast({ title: 'Account deleted', description: 'Your sign-in has been removed.' });
      router.push('/');
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Could not delete the account',
        description:
          error.code === 'auth/requires-recent-login' ? 'Log out, log back in and try again.' : error.message,
      });
    }
  };

  const handleSwitchRole = async (targetRole: 'seller' | 'buyer') => {
    if (!profileRef || !profile) return;
    setSwitchingRole(true);
    try {
      await updateDoc(profileRef, { role: targetRole, updatedAt: new Date().toISOString() });
      toast({ title: 'Account switched', description: `You are now a ${targetRole}.` });
      if (targetRole === 'seller' && profile.verificationStatus !== 'verified') router.push('/verify');
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Could not switch', description: error.message });
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleDeleteListing = (listingId: string) => {
    deleteDocumentNonBlocking(doc(firestore, 'listings', listingId));
    toast({ title: 'Listing deleted', description: 'It has been removed from the marketplace.' });
  };

  if (isUserLoading || (user && profilePending)) {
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
          <h1 className="text-3xl font-extrabold">Log in to see your dashboard</h1>
          <Link href="/login" className="btn mt-6">Log in</Link>
        </main>
      </>
    );
  }

  const isSeller = profile?.role === 'seller';
  const verified = profile?.verificationStatus === 'verified';
  const name = profile ? `${profile.firstName} ${profile.lastName}` : user.displayName;
  const defaultTab = isSeller ? 'listings' : 'purchases';
  const activeTab = !tab || (!isSeller && (tab === 'listings' || tab === 'sales')) ? defaultTab : tab;
  const movedKg = ((isSeller ? sales : purchases) ?? [])
    .filter((o) => o.status === 'completed')
    .reduce((sum, o) => sum + o.quantityKg, 0);
  const movedNaira = ((isSeller ? sales : purchases) ?? [])
    .filter((o) => o.status === 'completed')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        {!profile && (
          <p role="alert" className="mb-6 rounded-xl border-2 border-accent p-4">
            We could not find your profile. <Link href="/signup" className="font-semibold underline">Finish signing up</Link>.
          </p>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-4xl font-extrabold">{isSeller ? 'My farm' : 'My orders'}</h1>
            <p className="mt-1 text-muted-foreground">
              {name ? `Welcome back, ${name}. ` : ''}
              {movedKg > 0
                ? `${weight(movedKg)} ${isSeller ? 'sold' : 'received'} in completed orders, worth ${naira(movedNaira)}.`
                : 'Completed orders will add up here.'}
            </p>
          </div>
          {isSeller ? (
            <Link href="/listing/create" className="btn">List a by-product</Link>
          ) : (
            <Link href="/marketplace" className="btn-quiet">Browse the marketplace</Link>
          )}
        </div>

        {isSeller && !verified && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-accent p-4">
            <p>Your account is not verified yet.</p>
            <Link href="/verify" className="btn-quiet">Get verified</Link>
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setTab} className="mt-8">
          <TabsList className="mb-4 flex h-auto flex-wrap justify-start gap-2 bg-transparent p-0">
            {isSeller && <TabsTrigger value="listings" className={TAB}>My listings</TabsTrigger>}
            {isSeller && <TabsTrigger value="sales" className={TAB}>Sales</TabsTrigger>}
            <TabsTrigger value="purchases" className={TAB}>Purchases</TabsTrigger>
            <TabsTrigger value="verification" className={TAB}>Verification</TabsTrigger>
            <TabsTrigger value="settings" className={TAB}>Settings</TabsTrigger>
          </TabsList>

          {isSeller && (
            <TabsContent value="listings">
              {listingsPending ? (
                <p role="status" className="py-8 text-center">Loading listings</p>
              ) : listingsError ? (
                <p role="alert" className="py-8 text-center text-destructive">We could not load your listings. Refresh the page to try again.</p>
              ) : !listings?.length ? (
                <div className="rounded-xl border border-dashed border-input p-8 text-center">
                  <p>Nothing listed yet.</p>
                  <Link href="/listing/create" className="btn mt-4">List your first by-product</Link>
                </div>
              ) : (
                <ul className="divide-y divide-border border-y border-border">
                  {listings.map((item) => (
                    <li key={item.id} className="flex items-start gap-3 py-4 sm:gap-4">
                      <Thumb images={item.images} wasteType={item.wasteType} seed={item.id} />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{item.wasteTypeLabel}, {item.condition}</p>
                        <p className="text-sm text-muted-foreground">
                          {weight(item.quantityKg)} at {naira(item.pricePerKg)}/kg
                          {item.status !== 'active' && (
                            <span className="font-semibold text-foreground"> · {item.status === 'sold' ? 'Sold out' : item.status}</span>
                          )}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
                          <Link href={`/marketplace/${item.id}`} className="underline underline-offset-4">View</Link>
                          <Link href={`/listing/edit/${item.id}`} className="underline underline-offset-4">Edit</Link>
                          <AlertDialog>
                            <AlertDialogTrigger className="text-destructive underline underline-offset-4">Delete</AlertDialogTrigger>
                            <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-lg sm:max-w-lg">
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete this listing?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  {item.wasteTypeLabel} will be removed from the marketplace. This cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Keep listing</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDeleteListing(item.id)}
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                >
                                  Delete listing
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
          )}

          {isSeller && (
            <TabsContent value="sales">
              <OrderList
                orders={sales}
                pending={salesPending}
                failed={!!salesError}
                party="buyerName"
                empty={<p>No sales yet.</p>}
              />
            </TabsContent>
          )}

          <TabsContent value="purchases">
            <OrderList
              orders={purchases}
              pending={purchasesPending}
              failed={!!purchasesError}
              party="sellerName"
              empty={
                <>
                  <p>No purchases yet.</p>
                  <Link href="/marketplace" className="btn mt-4">Browse the marketplace</Link>
                </>
              }
            />
          </TabsContent>

          <TabsContent value="verification">
            <div className="rounded-xl border border-border bg-card p-6">
              <h2 className="text-xl font-bold">{verified ? 'You are verified' : 'You are not verified yet'}</h2>
              <p className="mt-1 text-muted-foreground">
                {verified
                  ? `Your badge is ${profile?.badge}.`
                  : 'Verification checks your NIN against the name on your profile.'}
              </p>
              {!verified && <Link href="/verify" className="btn mt-4">Start verification</Link>}
            </div>
          </TabsContent>

          <TabsContent value="settings" className="space-y-4">
            {profile && (
              <div className="rounded-xl border border-border bg-card p-6">
                <h2 className="text-xl font-bold">{isSeller ? 'Switch to a buyer account' : 'Become a seller'}</h2>
                <p className="mt-1 text-muted-foreground">
                  {isSeller
                    ? 'You will see the buyer dashboard. Your listings stay on the marketplace.'
                    : 'A seller account lets you list by-products for buyers.'}
                </p>
                <button
                  type="button"
                  className="btn-quiet mt-4"
                  disabled={switchingRole}
                  onClick={() => handleSwitchRole(isSeller ? 'buyer' : 'seller')}
                >
                  {switchingRole ? 'Switching' : isSeller ? 'Switch to buyer' : 'Switch to seller'}
                </button>
              </div>
            )}

            <div className="rounded-xl border border-border bg-card p-6">
              <h2 className="text-xl font-bold">Delete account</h2>
              <p className="mt-1 text-muted-foreground">
                This removes your sign-in. Your profile, listings and order records are not deleted with it, so delete any listings first.
              </p>
              <AlertDialog>
                <AlertDialogTrigger className="btn-quiet mt-4 text-destructive">Delete account</AlertDialogTrigger>
                <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-lg sm:max-w-lg">
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete your account?</AlertDialogTitle>
                    <AlertDialogDescription>
                      You will not be able to log in again. This cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep account</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDeleteAccount}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      Delete account
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </>
  );
}
