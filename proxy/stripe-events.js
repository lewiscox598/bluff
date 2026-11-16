// What each signed Stripe event changes (plan task 8; security item 3). Pure apart from the two functions
// passed in, so it is tested offline.
//
// Source of truth: Stripe's current subscription, not the event. For every handled event the subscription is
// retrieved again from Stripe, so events arriving late or out of order (an `updated` after a `deleted`, say)
// can only ever write Stripe's present state. Nothing a client sends decides a status.
export const HANDLED_EVENTS = [
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
];

const STATUSES = ['active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const idOf = (value) => (typeof value === 'string' ? value : value?.id ?? null);
const date = (seconds) => (typeof seconds === 'number' ? new Date(seconds * 1000) : null);

// The fields stored from a Stripe subscription. In API version 2026-10-28.endive the billing period is on
// the subscription's items, not on the subscription itself.
export function subscriptionFields(subscription) {
  const item = subscription.items?.data?.[0];
  return {
    status: STATUSES.includes(subscription.status) ? subscription.status : 'none', // unknown: not entitled
    customerId: idOf(subscription.customer),
    subscriptionId: subscription.id,
    periodStart: date(item?.current_period_start),
    periodEnd: date(item?.current_period_end),
  };
}

// Resolves with the log outcome. retrieveSubscription(id) asks Stripe; store.apply(event, change) records the
// event and makes the change in one transaction (db/billing.js).
export async function processEvent(event, { retrieveSubscription, store }) {
  if (event.livemode) return 'ignored: live mode';
  if (!HANDLED_EVENTS.includes(event.type)) return 'ignored: not a handled type';
  const object = event.data?.object ?? {};

  if (event.type === 'checkout.session.completed') {
    const userId = object.client_reference_id;
    const subscriptionId = idOf(object.subscription);
    if (object.mode !== 'subscription' || !subscriptionId || typeof userId !== 'string' || !UUID.test(userId)) {
      return store.apply(event, null);
    }
    const fields = subscriptionFields(await retrieveSubscription(subscriptionId));
    return store.apply(event, { kind: 'link', userId, fields });
  }

  const fields = subscriptionFields(await retrieveSubscription(object.id));
  return store.apply(event, { kind: 'update', fields });
}
