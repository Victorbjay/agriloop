'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { doc, onSnapshot, updateDoc, type DocumentReference } from 'firebase/firestore';
import Navbar from '@/components/layout/Navbar';
import { Texture } from '@/components/brand/Texture';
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
import { cancelOrderAction } from '@/app/actions/checkout';
import { unwrap } from '@/lib/action-result';
import { useFirebase, useMemoFirebase, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { naira, textureFor, weight } from '@/lib/materials';
import type { Order, OrderStatus } from '@/types';

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: 'Waiting for payment',
  payment_held: 'Paid, waiting for the seller',
  seller_confirmed: 'Confirmed by the seller',
  ready_for_pickup: 'Ready for pickup',
  completed: 'Completed',
  cancelled: 'Cancelled',
  disputed: 'Disputed',
};

const PATH = [
  { status: 'payment_held', label: 'Paid', at: 'timelinePaidAt' },
  { status: 'seller_confirmed', label: 'Confirmed by the seller', at: 'timelineConfirmedAt' },
  { status: 'ready_for_pickup', label: 'Ready for pickup', at: 'timelineReadyAt' },
  { status: 'completed', label: 'Received by the buyer', at: 'timelineCompletedAt' },
] as const;

// Each status change also stamps its timeline field.
const TIMELINE_FIELD: Partial<Record<OrderStatus, string>> = {
  seller_confirmed: 'timelineConfirmedAt',
  ready_for_pickup: 'timelineReadyAt',
  completed: 'timelineCompletedAt',
};

const day = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

function Notice({ title, href, action }: { title: string; href: string; action: string }) {
  return (
    <>
      <Navbar />
      <main className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="text-3xl font-extrabold">{title}</h1>
        <Link href={href} className="btn mt-6">{action}</Link>
      </main>
    </>
  );
}

function Confirm({
  trigger,
  className,
  disabled,
  title,
  description,
  action,
  onConfirm,
}: {
  trigger: string;
  className: string;
  disabled: boolean;
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger className={className} disabled={disabled}>{trigger}</AlertDialogTrigger>
      <AlertDialogContent className="max-w-[calc(100%-2rem)] rounded-lg sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>{action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { firestore } = useFirebase();
  const { user, isUserLoading } = useUser();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ref: DocumentReference; order: Order | null; failed?: boolean } | null>(null);

  const orderRef = useMemoFirebase(() => {
    if (!firestore || !id || !user) return null;
    return doc(firestore, 'orders', id);
  }, [firestore, id, user]);

  // Read directly rather than through useDoc: the rules refuse an order that does
  // not exist or is not yours, and useDoc turns that refusal into an app crash.
  useEffect(() => {
    if (!orderRef) return;
    return onSnapshot(
      orderRef,
      (snap) =>
        setResult({ ref: orderRef, order: snap.exists() ? { ...(snap.data() as Order), id: snap.id } : null }),
      (error) => setResult({ ref: orderRef, order: null, failed: error.code !== 'permission-denied' }),
    );
  }, [orderRef]);

  if (isUserLoading || (user && result?.ref !== orderRef)) {
    return (
      <>
        <Navbar />
        <p role="status" className="p-24 text-center">Loading</p>
      </>
    );
  }

  if (!user) return <Notice title="Log in to see this order" href="/login" action="Log in" />;

  const order = result?.order;
  if (!order) {
    return (
      <Notice
        title={result?.failed ? 'We could not load this order. Try again shortly.' : 'We could not find that order'}
        href="/dashboard"
        action="Go to your orders"
      />
    );
  }

  const isSeller = user.uid === order.sellerId;
  const isBuyer = user.uid === order.buyerId;
  const { status } = order;
  const step = PATH.findIndex((s) => s.status === status);
  const photo = order.listingSnapshotImages?.find(
    (src) => /^(data:image\/|https:\/\/)/.test(src) && !src.startsWith('https://picsum.photos/'),
  );

  // Mirrors firestore.rules (status changes) and cancelOrder (server).
  const advance: { to: OrderStatus; label: string } | null =
    isSeller && status === 'payment_held'
      ? { to: 'seller_confirmed', label: 'Confirm order' }
      : isSeller && status === 'seller_confirmed'
        ? { to: 'ready_for_pickup', label: 'Mark as ready for pickup' }
        : null;
  const canReceive = isBuyer && status === 'ready_for_pickup';
  const canCancel =
    (isBuyer && status === 'payment_held') || (isSeller && (status === 'payment_held' || status === 'seller_confirmed'));
  const canDispute = step >= 0 && status !== 'completed';

  const moveTo = async (to: OrderStatus) => {
    if (!orderRef) return;
    setBusy(true);
    const now = new Date().toISOString();
    const timelineField = TIMELINE_FIELD[to];
    try {
      await updateDoc(orderRef, {
        status: to,
        updatedAt: now,
        ...(timelineField ? { [timelineField]: now } : {}),
        ...(to === 'disputed' ? { disputeReason: 'Dispute raised from the order page.' } : {}),
      });
      toast({ title: 'Order updated', description: STATUS_LABEL[to] });
    } catch {
      toast({ variant: 'destructive', title: 'Could not update the order', description: 'Refresh the page and try again.' });
    } finally {
      setBusy(false);
    }
  };

  // Cancelling goes through the server, which refunds the buyer and returns the stock.
  const cancel = async () => {
    setBusy(true);
    try {
      unwrap(await cancelOrderAction({ idToken: await user.getIdToken(), orderId: order.id }));
      toast({ title: 'Order cancelled', description: 'A refund to the buyer has been recorded.' });
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Could not cancel',
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const facts: [string, React.ReactNode][] = [
    ['Weight', weight(order.quantityKg)],
    ['Price', `${naira(order.pricePerKg)}/kg`],
    ['Total paid', naira(order.totalAmount)],
    ['Ordered', day(order.createdAt)],
    ['Seller', isSeller ? 'You' : order.sellerName],
    ['Buyer', isBuyer ? 'You' : order.buyerName],
    ['Pickup from', order.pickupLocationAddress],
    [
      'Pickup phone',
      order.pickupLocationContactPhone ? (
        <a href={`tel:${order.pickupLocationContactPhone}`} className="underline">{order.pickupLocationContactPhone}</a>
      ) : (
        'Not provided'
      ),
    ],
  ];

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <Link href="/dashboard" className="text-sm font-semibold underline underline-offset-4">Back to orders</Link>

        {/* Laid out like a weighbridge ticket: what, how much, who, how far along. */}
        <article className="mt-5 overflow-hidden rounded-2xl border border-border bg-card">
          {photo ? (
            <div className="relative h-40 w-full">
              <Image src={photo} alt={order.listingSnapshotWasteTypeLabel} fill unoptimized className="object-cover" />
            </div>
          ) : (
            <div aria-hidden>
              <Texture material={textureFor(order.listingSnapshotWasteType)} seed={order.listingId} className="h-32 w-full" />
            </div>
          )}
          <div className="p-5 sm:p-6">
            <h1 className="break-words text-3xl font-extrabold">{order.listingSnapshotWasteTypeLabel}</h1>
            <p className="break-all text-sm font-semibold">Order {order.id}</p>
            <p role="status" className="mt-1 text-lg text-primary">{STATUS_LABEL[status]}</p>

            <dl className="mt-6 grid grid-cols-2 gap-4 border-t-2 border-dashed border-input pt-5">
              {facts.map(([term, value]) => (
                <div key={term} className="min-w-0">
                  <dt className="text-sm text-muted-foreground">{term}</dt>
                  <dd className="break-words font-semibold">{value}</dd>
                </div>
              ))}
            </dl>

            {step >= 0 && (
              <ol className="mt-6 space-y-3 border-t-2 border-dashed border-input pt-5">
                {PATH.map((s, i) => (
                  <li key={s.status} aria-current={i === step ? 'step' : undefined} className="flex items-center gap-3">
                    <span aria-hidden className={`h-4 w-4 shrink-0 rounded-full border-2 ${i <= step ? 'border-primary bg-primary' : 'border-input'}`} />
                    <span className={i <= step ? 'font-semibold' : 'text-muted-foreground'}>{s.label}</span>
                    <span className="sr-only">{i <= step ? '(done)' : '(not yet)'}</span>
                    {i <= step && <span className="ml-auto text-sm text-muted-foreground">{day(order[s.at])}</span>}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </article>

        <div className="mt-5 rounded-xl bg-muted p-4">
          <p>
            {status === 'payment_held' && (isSeller ? 'The buyer has paid. Confirm the order if you can supply it.' : 'Waiting for the seller to confirm your order.')}
            {status === 'seller_confirmed' && (isSeller ? 'Mark the order ready when it can be collected.' : 'The seller is getting your order ready.')}
            {status === 'ready_for_pickup' && (isBuyer ? 'Collect the material, then confirm that you received it.' : 'Waiting for the buyer to collect and confirm receipt.')}
            {status === 'completed' && 'The buyer confirmed receipt. Sellers are paid out manually after this step.'}
            {status === 'cancelled' && 'This order was cancelled and a refund to the buyer was recorded.'}
            {status === 'disputed' && 'A dispute was raised. The order cannot be moved forward from this page.'}
            {status === 'pending_payment' && 'Payment has not been confirmed yet.'}
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {advance && (
            <button type="button" className="btn" disabled={busy} onClick={() => moveTo(advance.to)}>{advance.label}</button>
          )}
          {canReceive && (
            <Confirm
              trigger="Confirm receipt"
              className="btn"
              disabled={busy}
              title="Confirm you received this order?"
              description="Only confirm once you have the material. The seller is paid out after this, and it cannot be undone."
              action="I received it"
              onConfirm={() => moveTo('completed')}
            />
          )}
          {canCancel && (
            <Confirm
              trigger="Cancel order"
              className="btn-quiet text-destructive"
              disabled={busy}
              title="Cancel this order?"
              description={`${isSeller ? 'The buyer' : 'You'} will be refunded ${naira(order.totalAmount)} through Paystack. This cannot be undone.`}
              action="Cancel and refund"
              onConfirm={cancel}
            />
          )}
          {canDispute && (
            <Confirm
              trigger="Raise a dispute"
              className="btn-quiet"
              disabled={busy}
              title="Raise a dispute?"
              description="The order will stop where it is. You will not be able to confirm, cancel or move it forward from this page."
              action="Raise dispute"
              onConfirm={() => moveTo('disputed')}
            />
          )}
          {busy && <span role="status">Working</span>}
        </div>
      </main>
    </>
  );
}
