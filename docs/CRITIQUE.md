# AgriLoop: Critique and Rebuild Plan

Scope: a read-through of the Next.js 15 + Firebase codebase (about 9,000 lines in `src/`), focused on the payment, identity, order, and security paths. Findings are ranked by risk. Each one cites the file where it happens.

## Status (2026-12-28)

The findings below describe the code **before** the Phase 0 and Phase 1 work.

- **Addressed:** items 1, 2, 3, 4, 5, 6, 8, 9, 11, 12, the listed build hiding, and the order-status rules. Rules are covered by 21 emulator tests (`npm run test:rules`).
- **Partly addressed:** item 7 (escrow). Order status changes are now enforced, but holding funds, paying sellers and refunds are still not built.
- **Still open:** real Interswitch sandbox end-to-end test, application unit and browser tests (item 10), lint warnings in older files, and all P2 items.
- **Action needed by a human:** rotate the old Interswitch hash key (it was committed to a public repo), and run the migration in the README (`npm run migrate:profiles`) so existing user documents stop exposing private data.

## Verdict

The product idea is strong and the UI has a clear visual language. The engineering underneath is not ready for real money or real identity data. The most serious problems are:

1. Orders are created from the browser after a payment popup, with no server-side verification.
2. The security rules let any user write their own verification badge and let anyone read every user's NIN.
3. A committed payment hash key and a demo NIN bypass live in production code.
4. The escrow promise on the success and order pages is not implemented.

Fix items 1 to 3 before any real transaction or real user data is handled.

---

## P0: Critical (security, money, personal data)

### 1. Orders are created client-side, without payment verification
- `src/app/cart/page.tsx` (around lines 36 to 73): when the Interswitch popup reports success, the browser writes one order per item with `status: 'payment_held'` and `paymentVerifiedAt` set to now. Nothing checks the transaction with Interswitch.
- The `interswitchRef` falls back to the string `'DEMO-REF'` when the gateway returns no reference, so a fake reference can be stored as a real one.
- `firestore.rules` allows a buyer to create an order with any status and any `totalAmount`. A user can therefore create a "paid" order that was never paid.
- **Fix:** Create orders in a server action or API route only after a server-side requery of the transaction (Interswitch transaction status API) confirms the amount and the reference. Store the order as `pending_payment` until then. The client should never be able to set `status` or `paymentVerifiedAt`.

### 2. Anyone can give themselves a verified badge
- `src/app/verify/page.tsx` (around lines 66 to 73) writes `ninVerified: true, verificationStatus: 'verified', badge: 'bronze'` straight from the client.
- `firestore.rules` lets the owner write any field on their own `users` document, so a user can set `badge: 'gold'` directly.
- The "Verified Member" and badge labels shown to buyers are therefore meaningless.
- **Fix:** Only a server action that has checked Interswitch can set `ninVerified` and `badge`. Lock those fields in the rules (`request.resource.data.badge == resource.data.badge` on client writes), or move the user profile to an Admin-SDK-only write path.

### 3. NIN numbers are publicly readable
- `firestore.rules`: `match /users/{userId} { allow read: if true; }`. The profile holds `nin`, `phone`, `email`, and `address`, so the whole user table can be scraped by anyone.
- This is personal data protected by Nigerian data protection law (NDPA 2023). It is a legal exposure, not only a technical one.
- **Fix:** Split the document. Keep public display fields (name, badge, business name) in `users/{uid}`. Move `nin`, `phone`, `email`, and `address` to `users/{uid}/private/profile`, readable only by the owner. Do not store the full NIN at all; store a salted hash or the verification result only.

### 4. Hardcoded payment secret and merchant credentials in source
- `src/lib/interswitch-server.ts` (line 147) falls back to a hardcoded `INTERSWITCH_HASH_KEY` and merchant code when the env vars are missing. The repo is public on GitHub, so this key is now public.
- **Fix:** Remove the fallbacks. Throw at startup if the env vars are missing. Rotate the sandbox hash key, even though it is a sandbox key, so the habit is right before a live key is ever used.

### 5. Identity check can be bypassed
- `src/lib/interswitch-server.ts` (lines 57 and 102): NIN `12345678901` is accepted in production code, returning a fake verified identity. The README advertises this NIN publicly, so any seller can use it.
- `src/app/signup/page.tsx` (lines 127 to 129): the name check is a substring test (`inputName.includes(ninFirstName)`). Typing "demo" or any short name that appears in the record can pass.
- `getNinFullDetailsAction` returns a fake "DEMO USER" record with `valid: true` on any error, which hides real failures.
- **Fix:** Demo behaviour belongs behind a `NODE_ENV !== 'production'` guard and a server-only flag. Compare names with normalised token matching (both first and last name must match). Return explicit errors instead of fake success.

### 6. Silent failure to a fallback token
- `src/lib/interswitch-server.ts` (lines 46 and 22): if auth fails, the code returns `"FALLBACK_TOKEN"` or `"DEMO_TOKEN"` and carries on. Production then runs on fake credentials without any alert.
- **Fix:** Throw. Log to an error tracker. Show the user a retry message.

### 7. Escrow is a promise the code does not keep
- The success page says "funds are secured in escrow" (`src/app/payment/callback/page.tsx`, line 34), and the order page says the seller is paid after the buyer confirms (`src/app/orders/[id]/page.tsx`, line 253).
- There is no code for holding funds, releasing them to a seller, refunds, or disputes. Money goes to the merchant account and nothing moves it on.
- Sellers can also cancel or move orders with no rules. The buyer can mark their own order `completed` without the seller ever confirming (`firestore.rules` lets either party update any status).
- **Fix:** Write the money flow down first (who holds funds, how release works, what a refund is). Then build it as server-side state transitions: `pending_payment → paid → seller_confirmed → ready → completed | disputed | refunded`. Enforce each transition in the rules or in a server action. Do not market escrow until this is real.

---

## P1: High (correctness and reliability)

### 7. Firestore rules are too loose
- `orders` can be updated by either party to any status, with any fields (`firestore.rules` lines 33 to 36).
- `listings` can be edited by the seller at any time, including `pricePerKg` after orders exist. Existing orders keep a `listingSnapshot*` copy, which is good, but nothing prevents editing a live listing mid-sale.
- No field validation anywhere: no types, no ranges, no string length limits. A listing can have a negative price.
- **Fix:** Validate shape and types in rules (`request.resource.data.keys().hasOnly([...])`, type checks, numeric ranges). Write a status state machine. Test the rules with the Firebase emulator.

### 8. Checkout trusts the client for prices
- `handleBulkPayment` computes `totalAmount` from `item.pricePerKg * item.quantity` using the cart in localStorage (`src/context/cart-context.tsx`). A user can edit localStorage to change the price before checkout.
- The hash sent to Interswitch is built from the client-supplied amount.
- **Fix:** The server recomputes every line from the listing documents (price, MOQ, stock) and rejects mismatches. The client only sends listing IDs and quantities.

### 9. Build hides errors
- `next.config.ts` sets `typescript.ignoreBuildErrors: true` and `eslint.ignoreDuringBuilds: true`. The build will pass with type errors in the code. `npm run typecheck` is the only check, and nothing runs it.
- **Fix:** Turn both off. Fix the errors. Add a CI step (`typecheck`, `lint`, `test`, `build`) that blocks merges.

### 10. Zero tests
- There are no test files in the repo. The rules, the price maths, the order state machine, and the NIN matching all have no coverage.
- **Fix:** Vitest for pure logic (pricing, hashing, state transitions, NIN matching). Firebase emulator tests for every rule. Playwright for the buyer checkout flow in the sandbox.

### 11. Payment page uses sandbox URLs in a live path
- `src/app/layout.tsx` loads `newwebpay.qa.interswitchng.com` and the server uses `qa.interswitchng.com` with `mode: "TEST"` hard-coded. There is no switch between sandbox and live.
- **Fix:** One config object chosen by an environment variable, with the sandbox and live base URLs, script URL, and mode in one place.

### 12. Docs and README expose demo credentials
- `README.md` lists two test user emails and passwords, plus the demo NIN. If any of these accounts exists in production, it is an open door.
- **Fix:** Move demo accounts into a seed script that runs only against the emulator. Delete them from the README. Rotate any password that exists in a live project.

---

## P2: Product and UX

- **Two sources of truth for the cart.** The cart lives in localStorage and is not tied to an account. It is lost across devices and can be tampered with (see item 8). Move it to Firestore under the user.
- **Order page is a stub for many states.** The timeline has four steps but the order can also be `cancelled`, `disputed`, or other statuses. Cancelling has no refund and no seller notice. Show what happens next for each status.
- **Success page copy is inaccurate.** "Your bulk transaction has been verified and funds are secured in escrow" is not yet true (item 7). Show "Payment received, awaiting confirmation" until the server confirms it.
- **Pickup contact is hard-coded.** `pickupLocationContactPhone: '08000000000'` is written into every order (`cart/page.tsx`, line 67). It should come from the seller's profile.
- **Mixed naming.** Order fields are named `listingSnapshot*` and `pickupLocation*` with no shared type, and `types/index.ts` does not match what is written. Define one schema (zod) and use it on the client and in the server for both reads and writes.
- **Unfinished pages.** "Contact Support" does nothing (`orders/[id]/page.tsx`, line 228). Check each button wires to a real action.
- **Mobile and maps.** The map and filters have not been checked on a phone. Run a mobile audit before launch.
- **Accessibility.** Some icon-only buttons and color-only status badges have no text alternative. Run an automated audit (axe) and fix the critical items.

## P3: Engineering hygiene

- **Stray files in the root.** `.modified` and `.aiexclude` are present without a clear purpose. Remove or document them.
- **Typed `any`.** `ninData: any`, `badge: any`, and `catch (error: any)` appear in signup and verify. Type them.
- **Duplicate code.** Signup and verify both call the NIN functions and both write the profile. Extract one `identity` module.
- **Logging.** `console.log` and `console.error` in server code print NIN and request details. Redact before logging.
- **Dependencies.** `next` is pinned to `15.5.9`. Check for security advisories and run `npm audit`. Remove `patch-package` if no patches exist.
- **Git history.** The repo history was reset on 2026-12-28 to a single commit. Keep future commits small and descriptive.

---

## Rebuild plan (proposed order)

**Phase 0: Stop the bleeding (1 to 2 days)**
1. Remove hardcoded keys and demo bypasses from production paths (items 4, 5, 6).
2. Tighten the Firestore rules: lock `badge`, `ninVerified`, `verificationStatus`; split private profile data (items 2, 3, 7).
3. Turn on TypeScript and lint in the build (item 9).
4. Rotate the sandbox hash key and remove demo credentials from the README (items 4, 12).

**Phase 1: Make payments real (about 1 week)**
5. Move order creation to a server action with a transaction requery (item 1).
6. Recompute prices on the server (item 8).
7. Write the escrow state machine and the refund and dispute rules (item 7).
8. Environment switch for sandbox and live (item 11).

**Phase 2: Quality (about 1 week)**
9. Shared zod schema for all documents, used by client and server.
10. Unit, rules, and end-to-end tests; CI gate (item 10).
11. Replace the localStorage cart with an account-bound cart.

**Phase 3: Product polish**
12. Empty, loading, and error states for every page; mobile audit; accessibility audit; real support and dispute flows.

## Decisions needed before rebuilding

- Is this a real launch with real money and real NINs, or still a hackathon prototype? The P0 items matter only for the first case, but the fixes are cheap either way.
- Who holds the money between buyer payment and seller payout: AgriLoop's merchant account (and who is legally responsible), or a licensed escrow partner?
- Should the rebuild keep the current UI, or redesign it? The critique above assumes the current UI and fixes the foundations under it.
