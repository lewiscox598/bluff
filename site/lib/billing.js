// Checkout and the customer portal for the signed-in user (tasks P3-09b and P3-14), shared by the two route
// handlers so they are tested without Next (site/test/billing.test.js). The API's dev routes
// (proxy/billing.js) do the same for the test user and stay as they are.
//
// Checkout: client_reference_id is the user's own ID, which the API's webhook links to the subscription
// (proxy/stripe-events.js). A user who already has a Stripe customer reuses it. A user whose subscription
// is live is sent to the portal instead, so nobody pays twice.
// Stripe: test mode only, with a restricted key (rk_test_); its ID and the user's never reach the log.
const LIVE = ['active', 'trialing', 'past_due'];

// kind: 'checkout' or 'portal'. Gives { status, body } for the route to send.
export async function billingSession(kind, { uid, subscription, stripe, priceId, origin, log = console.log }) {
  if (!stripe) return { status: 503, body: { error: 'billing is off' } };
  const customer = subscription?.stripe_customer_id ?? null;
  const returnUrl = `${origin}/account`;
  try {
    if (kind === 'checkout') {
      if (!/^price_[A-Za-z0-9]+$/.test(priceId ?? '')) return { status: 503, body: { error: 'billing is off' } };
      if (LIVE.includes(subscription?.status)) return { status: 409, body: { error: 'already subscribed' } };
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        line_items: [{ price: priceId, quantity: 1 }],
        client_reference_id: uid,
        ...(customer ? { customer } : {}),
        success_url: `${returnUrl}?subscribed=1`,
        cancel_url: returnUrl,
      });
      log('account: checkout session created');
      return { status: 200, body: { url: session.url } };
    }
    if (!customer) return { status: 409, body: { error: 'no subscription yet' } };
    const session = await stripe.billingPortal.sessions.create({ customer, return_url: returnUrl });
    log('account: portal session created');
    return { status: 200, body: { url: session.url } };
  } catch (error) {
    log(`account: ${kind} failed: ${error.constructor?.name ?? 'Error'}`);
    return { status: 500, body: { error: 'failed' } };
  }
}

// The account page's plan lines (task P4-05): the renewal or end date, and whether a cancellation is
// waiting. The database holds the status and the period's end (from the webhook); whether the subscription
// is set to end at that date lives only in Stripe, so it is read from Stripe when the page is shown. If that
// read fails (or billing is off), the page shows the stored date in words that are true either way.
export async function planSummary(subscription, { stripe, log = console.log } = {}) {
  const stored = { status: subscription?.status ?? 'none', periodEnd: subscription?.current_period_end ?? null, ending: null };
  const id = subscription?.stripe_subscription_id;
  if (!stripe || !id || stored.status === 'none') return stored;
  try {
    const s = await stripe.subscriptions.retrieve(id);
    const end = s.items?.data?.[0]?.current_period_end;
    const cancelAt = typeof s.cancel_at === 'number' ? s.cancel_at : null;
    return {
      status: stored.status,
      periodEnd: cancelAt ? new Date(cancelAt * 1000) : typeof end === 'number' ? new Date(end * 1000) : stored.periodEnd,
      ending: Boolean(s.cancel_at_period_end || cancelAt),
    };
  } catch (error) {
    log(`account: plan read failed: ${error.constructor?.name ?? 'Error'}`);
    return stored;
  }
}

const day = (date) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });

// { label, value } rows for the plan card, after the status. No row when there is nothing true to say.
export function planLines({ status, periodEnd, ending }) {
  if (!periodEnd) return [];
  const on = day(periodEnd);
  if (status === 'canceled') return [{ label: 'Ended', value: on }];
  if (!['active', 'trialing', 'past_due'].includes(status)) return [];
  if (ending === true) return [{ label: 'Cancellation', value: `Cancelled. Bluff works until ${on}, and you won’t be charged again.` }];
  if (ending === false) return [{ label: status === 'trialing' ? 'Trial ends' : 'Renews on', value: on }];
  return [{ label: 'Current period ends', value: on }];
}
