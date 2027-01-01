'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { useUser, useFirebase } from '@/firebase';
import { useCart } from '@/context/cart-context';

export default function Navbar() {
  const path = usePathname();
  const router = useRouter();
  const { user, isUserLoading } = useUser();
  const { auth } = useFirebase();
  const { totalItems } = useCart();

  const links = [
    { href: '/marketplace', label: 'Marketplace' },
    ...(user ? [{ href: '/dashboard', label: 'Dashboard' }] : []),
    { href: '/impact', label: 'Impact' },
  ];

  const logOut = async () => {
    await signOut(auth);
    router.push('/');
  };

  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="font-headline text-2xl font-extrabold text-primary">
          AgriLoop
        </Link>
        <nav className="order-3 flex w-full gap-5 text-sm font-semibold sm:order-none sm:w-auto">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={path === l.href ? 'page' : undefined}
              className="border-b-2 border-transparent py-1 hover:border-border aria-[current=page]:border-accent"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-4 text-sm font-semibold">
          <Link href="/cart">
            Cart
            {totalItems > 0 && <span className="ml-1.5 rounded-full bg-accent px-2 py-0.5 text-ink">{totalItems}</span>}
          </Link>
          {isUserLoading ? null : user ? (
            <button type="button" onClick={logOut}>Log out</button>
          ) : (
            <>
              <Link href="/login">Log in</Link>
              <Link href="/signup" className="btn !px-4 !py-2">Sign up</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
