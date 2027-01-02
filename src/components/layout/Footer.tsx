import Link from 'next/link';

const LINKS = [
  ['/privacy', 'Privacy'],
  ['/terms', 'Terms'],
  ['/verify', 'Get verified'],
  ['/impact', 'Impact'],
];

export default function Footer() {
  return (
    <footer className="mt-24 bg-ink text-paper">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-md space-y-2">
          <p className="font-headline text-xl font-bold">AgriLoop</p>
          <p className="text-sm text-paper/70">A marketplace for what is left after harvest.</p>
        </div>
        <nav className="flex flex-wrap gap-5 text-sm font-semibold">
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href} className="underline-offset-4 hover:underline">{label}</Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
