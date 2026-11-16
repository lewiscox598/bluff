// POST /account/portal: a Stripe customer portal session for the signed-in user (task P3-09b), returned as
// { url } for the page's script to open. A form POST that redirects to Stripe would be blocked by the site's
// form-action 'self' policy, which stays as it is. It needs this site's origin and the session's CSRF token
// (header X-CSRF-Token). Only users with a Stripe customer can open the portal.
import Stripe from 'stripe';
import { currentUser, sessionKey, siteOrigin, subscriptionOf } from '../../../lib/server.js';
import { SESSION_COOKIE, postAllowed } from '../../../lib/session.js';

const json = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request) {
  const cookieValue = request.cookies.get(SESSION_COOKIE)?.value;
  const allowed = postAllowed({
    origin: request.headers.get('origin'), siteOrigin: siteOrigin(), cookieValue, token: request.headers.get('x-csrf-token') ?? undefined, keyBase64: sessionKey(),
  });
  const uid = allowed ? currentUser(cookieValue) : null;
  if (!uid) return json(403, { error: 'forbidden' });
  const key = process.env.STRIPE_RESTRICTED_KEY ?? '';
  if (!/^rk_test_/.test(key)) return json(503, { error: 'billing is off' });
  try {
    const subscription = await subscriptionOf(uid);
    if (!subscription?.stripe_customer_id) return json(409, { error: 'no subscription yet' });
    const stripe = new Stripe(key, { apiVersion: '2026-10-28.endive' });
    const session = await stripe.billingPortal.sessions.create({ customer: subscription.stripe_customer_id, return_url: `${siteOrigin()}/account` });
    console.log('account: portal session created');
    return json(200, { url: session.url });
  } catch (error) {
    console.log(`account: portal failed: ${error.constructor?.name ?? 'Error'}`);
    return json(500, { error: 'failed' });
  }
}
