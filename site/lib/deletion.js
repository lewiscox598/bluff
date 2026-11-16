// Deleting the signed-in user's account (task P3-10c; plan task 10, security item 7, decision 7). The steps,
// tested with stand-ins (site/test/deletion.test.js); the route is in lib/server.js.
//
// 1. Any subscription that can still charge is cancelled at Stripe at once (not at the period's end).
//    If that fails, nothing is deleted and the user is told the deletion could not finish: an account must
//    never be deleted while it can still be charged. A subscription Stripe no longer has counts as cancelled.
// 2. delete_account (migration 006) records the sign-in subject for Lewis's manual removal and deletes the
//    users row; the cascade removes the subscription row, usage and consents.
// The log gets "account deleted", or a failure's class only: never an ID, an email or a Stripe ID.
const ENDED = ['canceled', 'incomplete_expired'];

export async function deleteAccountSteps({ uid, subscription, stripe, deleteRow, log = console.log }) {
  const subscriptionId = subscription?.stripe_subscription_id ?? null;
  if (subscriptionId && !ENDED.includes(subscription.status)) {
    if (!stripe) return { status: 503, body: { error: 'could not finish' } };
    try {
      await stripe.subscriptions.cancel(subscriptionId);
    } catch (error) {
      if (error?.code !== 'resource_missing') {
        log(`account: deletion stopped: the Stripe cancel failed (${error?.type ?? error?.constructor?.name ?? 'Error'})`);
        return { status: 502, body: { error: 'could not finish' } };
      }
    }
  }
  try {
    await deleteRow(uid);
  } catch (error) {
    log(`account: deletion failed: ${error?.constructor?.name ?? 'Error'}`);
    return { status: 500, body: { error: 'could not finish', cancelled: Boolean(subscriptionId) } };
  }
  log('account deleted');
  return { status: 200, body: { ok: true } };
}
