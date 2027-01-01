# AgriLoop

**AgriLoop** is a B2B digital marketplace that transforms agricultural waste in West Africa into valuable resources by connecting farmers and agro-processors with industries like bioenergy, fertilizer, and construction.

---

## Core Goal
To eliminate agricultural waste by 2030 using **AI-powered pricing** and **server-verified payments**, creating a transparent and efficient waste-to-value economy.

---

## How It Works
- **AI Engine** helps sellers create optimized listings and suggests fair market prices  
- **Buyers** can purchase from multiple sellers in one transaction  
- **Payments** go through Paystack. Sellers are paid out after the buyer confirms receipt (manual for now; this is not an escrow service)  
- **Seller Verification** is done through NIN to ensure trust and authenticity  

---

## Key Features
- **AI Valorization**: Smart descriptions + dynamic pricing  
- **Bulk Buying**: One cart, multiple sellers  
- **Order tracking**: paid, confirmed, ready, received, with refunds on cancellation  
- **Identity Verification**: NIN-based seller validation  

---

## Tech Stack (Simplified)
Built with modern tools like:
- React & Next.js  
- Firebase  
- Tailwind CSS  
- Google Gemini (AI)  
- Paystack (payments), Interswitch (identity)  

---

## Big Idea
AgriLoop turns agricultural waste into economic opportunity while promoting sustainability, transparency, and trust in the marketplace.

## TEAM ROLE 
- **JOY UMOFIA** (Product Designer)
- **VICTOR OKPE** (FrontEnd)
- **AL-AMEEN AMEEN** (BackEnd)

### Running the Project
1. Clone the repository.
2. Install dependencies: `npm ci --legacy-peer-deps`.
3. Copy `.env.example` to `.env` and fill in the values. Every secret is required; the app refuses to start a payment or identity check without them.
4. Run the development server: `npm run dev`.
5. For AI flows: `npm run genkit:dev`.

### Going live
1. Set the variables in `.env.example` on the host, including `APP_URL`.
2. In Paystack > Settings > API Keys & Webhooks, set the webhook URL to `{APP_URL}/api/webhooks/paystack`.
3. Deploy `firestore.rules` together with the app.
4. Run `npm run ops:report -- --project=<projectId>` regularly: it lists sellers to pay, refunds that did not go through and open disputes.

### Checks
- `npm run test:payments` and `npm run test:rules` run the money and access tests against the Firestore emulator (needs Java).
- `npm run typecheck` runs TypeScript.
- `npm run lint` runs ESLint.
- `npm run build` runs both, then builds. Type or lint errors fail the build.

### Security model
- Money, identity and checkout data are written only by server actions (`src/app/actions`) using the Firebase Admin SDK. Firestore rules block those writes from the browser.
- Payment success is decided by a server-side Paystack verification, with the amount and currency checked against the server's own total. The webhook (`/api/webhooks/paystack`) is signature-checked and makes the orders even if the buyer closes the tab.
- Stock is taken when payment is confirmed. Anything that sold out meanwhile, and any cancelled order, is refunded.
- Orders move through a fixed set of status changes, enforced in `firestore.rules`.
- A critique and rebuild plan is in [docs/CRITIQUE.md](docs/CRITIQUE.md).

### One-time migration of existing users
Accounts created before the private-profile change still have contact details and NINs in their public document. Back up Firestore, deploy the new app and `firestore.rules`, then preview and apply:

1. Preview, with no writes: `npm run migrate:profiles -- --project=<projectId>`
2. Apply: `npm run migrate:profiles -- --project=<projectId> --apply`

It needs `FIREBASE_SERVICE_ACCOUNT_KEY`, and `--apply` needs the same `NIN_HASH_SECRET` as the app. It does not change badges or verification status. Tests: `npm run test:migration`.

---
## 🧪 Testing

Testing uses sandbox accounts only. Create your own test accounts through the sign-up page. Demo identity (NIN bypass) works only when `ALLOW_DEMO_IDENTITY=true` and the app is not running in production. For payments use a Paystack test key and Paystack's test cards.


Look at the [PRD](https://www.notion.so/Agriloop-330f3e8e3d9480b89760f39abb54b305?source=copy_link) to learn more.

**Live URL** [agriloop.com](https://agriloop-theta.vercel.app/) to learn more.

---
Developed for the Enyata Buildathon 2026 & Interswitch Hackathon | Closing the Loop on Agricultural Waste.