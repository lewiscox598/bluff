// Account deletion's steps (task P3-10c; lib/deletion.js) with a stand-in Stripe and database: Stripe is
// cancelled first, a failed cancel deletes nothing, and the log holds "account deleted" and nothing else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deleteAccountSteps } from '../lib/deletion.js';

const UID = '3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';

function stand({ cancel = async () => ({ status: 'canceled' }) } = {}) {
  const order = [];
  const logs = [];
  return {
    order, logs, log: (l) => logs.push(l),
    stripe: { subscriptions: { cancel: async (id) => { order.push(`cancel ${id}`); return cancel(id); } } },
    deleteRow: async (uid) => { order.push(`delete ${uid}`); },
  };
}

test('a live subscription is cancelled at Stripe first, then the account is deleted; the log says only "account deleted"', async () => {
  for (const status of ['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']) {
    const s = stand();
    const result = await deleteAccountSteps({ uid: UID, subscription: { status, stripe_subscription_id: 'sub_1', stripe_customer_id: 'cus_1' }, ...s });
    assert.deepEqual(result, { status: 200, body: { ok: true } }, status);
    assert.deepEqual(s.order, ['cancel sub_1', `delete ${UID}`], status);
    assert.deepEqual(s.logs, ['account deleted']);
  }
});

test('nothing to cancel (none, already cancelled, or gone at Stripe) still deletes', async () => {
  for (const subscription of [null, { status: 'none', stripe_subscription_id: null }, { status: 'canceled', stripe_subscription_id: 'sub_1' }]) {
    const s = stand();
    assert.equal((await deleteAccountSteps({ uid: UID, subscription, ...s })).status, 200);
    assert.deepEqual(s.order, [`delete ${UID}`]);
  }
  const gone = stand({ cancel: async () => { throw Object.assign(new Error('No such subscription'), { code: 'resource_missing', type: 'StripeInvalidRequestError' }); } });
  assert.equal((await deleteAccountSteps({ uid: UID, subscription: { status: 'active', stripe_subscription_id: 'sub_1' }, ...gone })).status, 200);
});

test('if the cancel fails, or billing is off with a live subscription, nothing is deleted', async () => {
  const refused = stand({ cancel: async () => { throw Object.assign(new Error('permission sub_1 cus_1'), { type: 'StripePermissionError', code: 'secret_key_required' }); } });
  const result = await deleteAccountSteps({ uid: UID, subscription: { status: 'active', stripe_subscription_id: 'sub_1' }, ...refused });
  assert.deepEqual(result, { status: 502, body: { error: 'could not finish' } });
  assert.deepEqual(refused.order, ['cancel sub_1'], 'no delete after a failed cancel');
  assert.deepEqual(refused.logs, ['account: deletion stopped: the Stripe cancel failed (StripePermissionError)']);
  const off = stand();
  assert.equal((await deleteAccountSteps({ uid: UID, subscription: { status: 'active', stripe_subscription_id: 'sub_1' }, ...off, stripe: null })).status, 503);
  assert.deepEqual(off.order, []);
  // A failed database delete after a cancel says so, and logs the class only.
  const broken = stand();
  broken.deleteRow = async () => { throw new TypeError(`no such user ${UID}`); };
  const after = await deleteAccountSteps({ uid: UID, subscription: { status: 'active', stripe_subscription_id: 'sub_1' }, ...broken });
  assert.deepEqual(after, { status: 500, body: { error: 'could not finish', cancelled: true } });
  assert.deepEqual(broken.logs, ['account: deletion failed: TypeError']);
});
