// Billing routes on the API (plan task 8; security item 3). Test mode only.
//
//   POST /billing/checkout   a Checkout session for the test user: returns { url }
//   POST /billing/portal     a customer portal session for the test user: returns { url }
//   GET  /billing/done       the fixed page Checkout and the portal return to
//   POST /stripe/webhook     signed Stripe events; nothing else changes entitlement
//
// The two /billing POSTs are for development only, until the site and the sign-in provider exist (tasks 9
// and 2). They accept only the Bluff extension's origin and the test pass in the Authorization header
// ("Bearer <pass>"), compared in constant time and rate-limited per address like a websocket's wrong pass.
// They map to the fixed test user. Responses carry only the Stripe URL.
//
// Logging: event IDs, types and outcomes only; never a key, a signature, a body or a URL.
import { EXTENSION_ORIGIN, TEST_USER_ID, clientAddress, passMatches } from './api.js';
import { processEvent } from './stripe-events.js';

export const MAX_WEBHOOK_BYTES = 256 * 1024;

const DONE_PAGE = `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><title>Bluff (test)</title></head>
<body style="font: 16px/1.5 system-ui, sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1rem">
<h1>Bluff (test mode)</h1><p>You can close this tab and go back to Bluff.</p></body></html>
`;

function send(response, status, body, headers = {}) {
  const json = typeof body !== 'string';
  response.writeHead(status, { 'Content-Type': json ? 'application/json' : 'text/plain', 'Cache-Control': 'no-store', ...headers });
  response.end(json ? JSON.stringify(body) : body);
}

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(Object.assign(new Error('too large'), { tooLarge: true })); request.destroy(); return; }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks)));
    request.on('error', reject);
  });
}

// stripe: a Stripe client made with the restricted test key, or null when billing is not configured. Then
// the webhook answers 503, and the /billing POSTs answer 503 once the origin and pass checks pass, so a
// caller can tell "billing is off" from "no such route" (426). webhookSecret: the endpoint's signing secret. store: db/billing.js.
// customerId(userId): the user's Stripe customer, read as bluff_app.
export function createBilling({
  stripe, webhookSecret, priceId, publicUrl, testPass, limiter, trustProxy = false, store, customerId,
  log = console.log, origin = EXTENSION_ORIGIN,
}) {
  const configured = Boolean(stripe && webhookSecret && priceId && publicUrl && store);
  const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };

  async function devRoute(request, response, path) {
    if (request.headers.origin !== origin) return send(response, 403, { error: 'forbidden' });
    if (request.method === 'OPTIONS') {
      return send(response, 204, '', { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Authorization', 'Access-Control-Max-Age': '600' });
    }
    if (request.method !== 'POST') return send(response, 405, { error: 'POST only' }, cors);
    const ip = clientAddress(request, trustProxy);
    if (!testPass) return send(response, 503, { error: 'test pass not configured' }, cors);
    if (limiter.blocked(ip)) return send(response, 429, { error: 'too many attempts' }, cors);
    const [scheme, pass] = String(request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !passMatches(testPass, pass)) {
      limiter.fail(ip);
      return send(response, limiter.blocked(ip) ? 429 : 401, { error: 'wrong pass' }, cors);
    }
    if (!configured) return send(response, 503, { error: 'billing not configured' }, cors);
    const returnUrl = `${publicUrl}/billing/done`;
    const customer = await customerId(TEST_USER_ID);
    if (path === '/billing/checkout') {
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        line_items: [{ price: priceId, quantity: 1 }],
        client_reference_id: TEST_USER_ID,
        ...(customer ? { customer } : {}),
        success_url: returnUrl,
        cancel_url: returnUrl,
      });
      log('billing: checkout session created for the test user');
      return send(response, 200, { url: session.url }, cors);
    }
    if (!customer) return send(response, 409, { error: 'no subscription yet: subscribe first' }, cors);
    const session = await stripe.billingPortal.sessions.create({ customer, return_url: returnUrl });
    log('billing: portal session created for the test user');
    return send(response, 200, { url: session.url }, cors);
  }

  async function webhook(request, response) {
    if (request.method !== 'POST') return send(response, 405, { error: 'POST only' });
    if (!configured) return send(response, 503, { error: 'billing not configured' });
    const signature = request.headers['stripe-signature'];
    if (typeof signature !== 'string' || signature === '') return send(response, 400, { error: 'missing signature' });
    let body;
    try { body = await readBody(request, MAX_WEBHOOK_BYTES); } catch (error) {
      return send(response, error.tooLarge ? 413 : 400, { error: error.tooLarge ? 'too large' : 'unreadable body' });
    }
    let event;
    try {
      event = stripe.webhooks.constructEvent(body, signature, webhookSecret); // default tolerance: 300 s
    } catch {
      log('stripe webhook: refused, bad signature');
      return send(response, 400, { error: 'bad signature' });
    }
    const outcome = await processEvent(event, { retrieveSubscription: (id) => stripe.subscriptions.retrieve(id), store });
    log(`stripe webhook ${event.id} ${event.type}: ${outcome}`);
    return send(response, 200, { received: true });
  }

  // Resolves true if it handled the request. A failure answers 500, so Stripe retries a webhook later.
  return async function handle(request, response) {
    const path = new URL(request.url, 'http://x').pathname;
    try {
      if (path === '/billing/checkout' || path === '/billing/portal') { await devRoute(request, response, path); return true; }
      if (path === '/stripe/webhook') { await webhook(request, response); return true; }
      if (path === '/billing/done' && request.method === 'GET') {
        send(response, 200, DONE_PAGE, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
        return true;
      }
      return false;
    } catch (error) {
      log(`billing: ${path} failed: ${error.type ?? error.code ?? error.name}`);
      if (!response.headersSent) send(response, 500, { error: 'failed' }, path.startsWith('/billing/') ? cors : {});
      return true;
    }
  };
}
