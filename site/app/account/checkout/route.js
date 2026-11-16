// POST /account/checkout: a Stripe Checkout session for the signed-in user's subscription (task P3-14),
// returned as { url } for the page's script to open, as the portal is. The same origin and CSRF checks.
// The steps: lib/billing.js.
import { billingRoute } from '../../../lib/server.js';

export function POST(request) {
  return billingRoute('checkout', request);
}
