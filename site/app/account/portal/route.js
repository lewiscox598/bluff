// POST /account/portal: a Stripe customer portal session for the signed-in user (task P3-09b), returned as
// { url } for the page's script to open. A form POST that redirects to Stripe would be blocked by the site's
// form-action 'self' policy, which stays as it is. It needs this site's origin and the session's CSRF token
// (header X-CSRF-Token). Only users with a Stripe customer can open the portal. The steps: lib/billing.js.
import { billingRoute } from '../../../lib/server.js';

export function POST(request) {
  return billingRoute('portal', request);
}
