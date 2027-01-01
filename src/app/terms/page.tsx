import type { Metadata } from 'next';
import Link from 'next/link';
import Navbar from '@/components/layout/Navbar';

export const metadata: Metadata = { title: 'Terms of use | AgriLoop' };

// TODO(legal): add the operator's registered company name, registration number and address.
// TODO(legal): add the effective date of these terms.
// TODO(legal): publish a support email or phone number and show it under "Problems and disputes".
// TODO(legal): state refund timing once confirmed.
// TODO(legal): state when and how sellers are paid, and any fee or commission.
// TODO(legal): decide the dispute process, governing law, liability wording and minimum user age.
// This text describes how the software behaves. It has not been reviewed by a lawyer.

const SECTIONS: { title: string; points: string[] }[] = [
  {
    title: 'What AgriLoop is',
    points: [
      'AgriLoop is a marketplace where sellers list agricultural by-products and buyers order them.',
      'The goods belong to the seller until the sale is made. AgriLoop does not grade, store, inspect or transport them.',
      'Descriptions, quantities, quality grades, prices and photos come from sellers. A verification badge means a seller’s identity check matched their name. It says nothing about the goods.',
    ],
  },
  {
    title: 'Accounts',
    points: [
      'Give your real name and accurate contact details, and keep your password private.',
      'Only list material that you have the right to sell, and describe it honestly.',
      'You are responsible for following the laws that apply to handling, moving and using the material.',
    ],
  },
  {
    title: 'Orders and payment',
    points: [
      'Payments are processed by Paystack. You enter your card or bank details with Paystack, not on AgriLoop.',
      'Prices and stock are checked again when you start a payment. An order is made only after Paystack confirms the payment.',
      'One payment can cover lots from several sellers. Each lot becomes its own order.',
      'The buyer collects the material. The seller confirms the order, then marks it ready for pickup.',
      'AgriLoop is not an escrow service. Paying through AgriLoop does not place your money with an independent third party.',
      'Sellers are paid manually after the buyer confirms receipt. Only confirm receipt once you have the material.',
    ],
  },
  {
    title: 'Cancellations and refunds',
    points: [
      'A buyer can cancel a paid order until the seller confirms it. A seller can cancel until they mark it ready for pickup.',
      'A cancelled order is refunded to the buyer through Paystack.',
      'If stock runs out while you are paying, no order is made for that lot and the amount is refunded through Paystack. The same applies if the amount paid does not match the checkout.',
      'A refund that fails to send automatically has to be checked and handled by a person.',
    ],
  },
  {
    title: 'Problems and disputes',
    points: [
      'Before an order is completed, the buyer or the seller can mark it as disputed. A disputed order can no longer be moved on or cancelled from the site.',
      'There is no automatic decision on a dispute, and marking an order as disputed does not refund it.',
      'A support address has not been published on this site yet.',
    ],
  },
  {
    title: 'Changes to these terms',
    points: ['These terms may change. The version on this page is the current one.'],
  },
];

export default function TermsPage() {
  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-2xl px-4 py-12">
        <h1 className="text-4xl font-extrabold">Terms of use</h1>
        <p className="mt-2 text-muted-foreground">
          How buying and selling on AgriLoop works. How we handle your information is in the{' '}
          <Link href="/privacy" className="underline">privacy policy</Link>.
        </p>
        {SECTIONS.map((section) => (
          <section key={section.title} className="mt-10 border-t border-border pt-6">
            <h2 className="text-2xl font-bold">{section.title}</h2>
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
