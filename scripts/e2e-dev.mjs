// Run the whole app against local emulators and a stand-in Paystack.
// Nothing reaches the real Firebase project or Paystack. Usage: npm run e2e:dev
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

const STUB = 'http://localhost:4010';
const transactions = new Map();
const refunds = [];

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

createServer(async (req, res) => {
  const url = new URL(req.url, STUB);
  let raw = '';
  for await (const chunk of req) raw += chunk;

  if (url.pathname === '/transaction/initialize') {
    const input = JSON.parse(raw);
    transactions.set(input.reference, { ...input, status: 'abandoned', id: transactions.size + 1 });
    return send(res, 200, { status: true, data: { authorization_url: `${STUB}/pay/${input.reference}` } });
  }
  if (url.pathname.startsWith('/transaction/verify/')) {
    const t = transactions.get(url.pathname.split('/').pop());
    return t
      ? send(res, 200, { status: true, data: { id: t.id, reference: t.reference, status: t.status, amount: t.amount, currency: 'NGN' } })
      : send(res, 404, { status: false, message: 'Not found' });
  }
  if (url.pathname === '/refund') {
    refunds.push(JSON.parse(raw));
    return send(res, 200, { status: true, data: {} });
  }
  if (url.pathname === '/refunds') return send(res, 200, refunds);

  const [, page, reference, action] = url.pathname.split('/');
  const t = page === 'pay' && transactions.get(reference);
  if (!t) return send(res, 404, { status: false, message: 'Not found' });
  if (action) {
    t.status = action === 'approve' ? 'success' : 'failed';
    res.writeHead(302, { Location: `${t.callback_url}?reference=${reference}` });
    return res.end();
  }
  return send(res, 200, `<h1>Stand-in Paystack</h1><p>${t.amount / 100} NGN</p>
    <a href="/pay/${reference}/approve">Approve payment</a> <a href="/pay/${reference}/decline">Decline payment</a>`, 'text/html');
}).listen(4010);

const env = {
  ...process.env,
  NEXT_PUBLIC_USE_EMULATORS: 'true',
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo-agriloop',
  NEXT_PUBLIC_FIREBASE_API_KEY: 'fake-api-key',
  NEXT_PUBLIC_FIREBASE_APP_ID: 'demo',
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: 'demo-agriloop.firebaseapp.com',
  // Empty values win over .env files, so no real credentials are used.
  FIREBASE_SERVICE_ACCOUNT_KEY: '',
  GOOGLE_APPLICATION_CREDENTIALS: '',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  PAYSTACK_SECRET_KEY: 'sk_test_local_stub',
  PAYSTACK_STUB_URL: STUB,
  APP_URL: 'http://localhost:9002',
  NIN_HASH_SECRET: 'local-only-secret',
  ALLOW_DEMO_IDENTITY: 'true',
};

spawn('npx firebase emulators:exec --only auth,firestore --project demo-agriloop "npx next dev --turbopack -p 9002"', {
  shell: true,
  stdio: 'inherit',
  env,
}).on('exit', (code) => process.exit(code ?? 0));
