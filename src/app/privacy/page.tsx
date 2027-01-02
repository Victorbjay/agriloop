import type { Metadata } from 'next';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';

export const metadata: Metadata = { title: 'Privacy policy | AgriLoop' };

// TODO(legal): name the data controller (registered company, registration number, address).
// TODO(legal): publish a support or privacy contact for access, correction and deletion requests.
// TODO(legal): set retention periods; the code deletes nothing on a schedule.
// TODO(legal): confirm lawful bases, rights wording and any transfer outside Nigeria (Nigeria Data Protection Act 2023).
// TODO(legal): name the hosting provider in use, and add an effective date.
// Keep this page in step with src/app/actions, src/lib/server, src/ai and firestore.rules.

const SECTIONS: { title: string; intro?: string; points: string[] }[] = [
  {
    title: 'Anyone can see this',
    intro: 'The following can be read by anyone, including people who are not logged in.',
    points: [
      'Your profile: first and last name, whether you buy or sell, verification status and badge, and when the profile was created and updated. A business name and registration number too, if they are added.',
      'Your listings: the material, quantity, price, pickup address, description, photos and the seller name shown on them. That name may be the first part of your email address.',
    ],
  },
  {
    title: 'What is private to you',
    points: [
      'Your email address, phone number and any address saved to your private profile.',
      'If your identity check succeeds: the last four digits of your NIN, a coded fingerprint of it, and the date. The full NIN is not saved by AgriLoop.',
      'Your password is handled by Firebase Authentication. AgriLoop’s own database does not hold it.',
    ],
  },
  {
    title: 'Orders and payments',
    points: [
      'An order is visible to its buyer and seller. It holds their names, what was bought, the amounts, payment references, the pickup address, the seller’s phone number, the order’s progress and any dispute note.',
      'AgriLoop also keeps checkout and refund records that you cannot read from the site, including the buyer’s account ID, the items, the amounts and the payment reference.',
      'Card and bank details are entered with Paystack and are not saved by AgriLoop.',
    ],
  },
  {
    title: 'Who receives information',
    points: [
      'Paystack receives your email address, the amount and a payment reference, plus whatever you give it on its payment page.',
      'Google Firebase provides sign-in and the database. If you sign in with Google, Google shares your name and email address with us.',
      'Interswitch’s identity service receives your NIN when you ask us to check it.',
      'If a seller uses the writing or pricing suggestions, Google’s AI service receives the listing details entered, which can include the pickup address and description.',
      'Some listing pictures load from outside image hosts, which can see your IP address.',
      'The provider that hosts this site processes the requests your browser makes.',
    ],
  },
  {
    title: 'Stored in your browser',
    points: [
      'Your cart is saved in your browser’s local storage.',
      'Firebase saves your sign-in in your browser so you stay logged in.',
    ],
  },
  {
    title: 'Deleting your account',
    points: [
      'The delete account button on your dashboard removes your sign-in. It does not currently erase your profile, listings, orders or other records.',
      'A contact address for access, correction or deletion requests has not been published yet.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-2xl px-4 py-12">
        <h1 className="text-4xl font-extrabold">Privacy policy</h1>
        <p className="mt-2 text-muted-foreground">
          What AgriLoop stores, who can see it and where it goes. We use it to run your account, show listings, take
          payments and check identities. The rules for buying and selling are in the{' '}
          <Link href="/terms" className="underline">terms of use</Link>.
        </p>
        {SECTIONS.map((section) => (
          <section key={section.title} className="mt-10 border-t border-border pt-6">
            <h2 className="text-2xl font-bold">{section.title}</h2>
            {section.intro && <p className="mt-3">{section.intro}</p>}
            <ul className="mt-4 list-disc space-y-3 pl-5">
              {section.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
