// What the extension signs in to the API with, and when it renews (task P3-14; extension/credentials.js).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RENEW_BEFORE_MS, authMessage, credentialFrom, needsRenewal, renewDelay } from '../extension/credentials.js';

const NOW = 1_800_000_000_000;

test('a development copy\'s test pass wins; otherwise an unexpired token; otherwise nothing', () => {
  const session = { accessToken: 'tok', expiresAt: NOW + 3_600_000 };
  assert.deepEqual(credentialFrom({ testPass: 'p' }, session, NOW), { testPass: 'p' });
  assert.deepEqual(authMessage(credentialFrom({ testPass: 'p' }, session, NOW)), { type: 'auth', pass: 'p' });
  assert.deepEqual(credentialFrom({}, session, NOW), { token: 'tok', expiresAt: NOW + 3_600_000 });
  assert.deepEqual(authMessage(credentialFrom({}, session, NOW), { mode: 'review' }), { type: 'auth', token: 'tok', mode: 'review' });
  assert.equal(credentialFrom({ testPass: '' }, { accessToken: 'tok', expiresAt: NOW }, NOW), null, 'an expired token is not used');
  assert.equal(credentialFrom({}, {}, NOW), null);
  assert.equal(authMessage(null), null);
});

test('the token is renewed five minutes before it expires, or at once if that has passed', () => {
  assert.equal(RENEW_BEFORE_MS, 5 * 60_000);
  assert.equal(renewDelay(NOW + 3_600_000, NOW), 3_600_000 - 300_000, 'a one-hour token: after 55 minutes');
  assert.equal(renewDelay(NOW + 300_001, NOW), 1);
  assert.equal(renewDelay(NOW + 300_000, NOW), 0);
  assert.equal(renewDelay(NOW + 60_000, NOW), 0, 'never negative');
  assert.equal(needsRenewal(NOW + 299_999, NOW), true);
  assert.equal(needsRenewal(NOW + 300_001, NOW), false);
});
