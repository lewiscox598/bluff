// The site's rate limits (security item 5; lib/rate-limit.js): the limiter, the trusted address, and 429s
// from the production build on the sign-in callback, checkout, portal and delete, per address and per user.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import { LIMITS, WINDOW_MS, clientAddress, createLimiter } from '../lib/rate-limit.js';
import { SESSION_COOKIE, csrfToken, newSession, seal } from '../lib/session.js';
import { startSite } from './server.js';

const KEY = crypto.randomBytes(32).toString('base64');
process.env.SESSION_KEY = KEY;
process.env.BLUFF_SITE_URL = 'http://127.0.0.1:1';
process.env.BLUFF_TRUST_PROXY = '1';

let site;
before(async () => { site = await startSite(); process.env.BLUFF_SITE_URL = site.url; });
after(() => site?.close());

test('the limiter counts within the window, forgets after it, and gives Retry-After', () => {
  let t = 0;
  const limiter = createLimiter({ now: () => t });
  for (let i = 0; i < 3; i += 1) assert.equal(limiter.over('k', 3), false);
  assert.equal(limiter.over('k', 3), true);
  t = 60_000;
  assert.equal(limiter.retryAfter('k'), WINDOW_MS / 1000 - 60);
  assert.equal(limiter.over('other', 3), false, 'keys are separate');
  t = WINDOW_MS;
  assert.equal(limiter.over('k', 3), false, 'forgotten after the window');
});

test('the address is the rightmost forwarded entry, without its port, and only when trusted', () => {
  const h = (v) => new Headers(v === undefined ? {} : { 'x-forwarded-for': v });
  assert.equal(clientAddress(h('6.6.6.6, 1.2.3.4:5678'), true), '1.2.3.4', 'the client-controlled left is ignored');
  assert.equal(clientAddress(h('[2001:db8::1]:5678'), true), '2001:db8::1');
  assert.equal(clientAddress(h('2001:db8::1'), true), '2001:db8::1');
  assert.equal(clientAddress(h('1.2.3.4'), false), 'local');
  assert.equal(clientAddress(h(undefined), true), 'local');
});

const session = () => {
  const value = seal(newSession(crypto.randomUUID()), KEY);
  return { Cookie: `${SESSION_COOKIE}=${value}`, Origin: site.url, 'X-CSRF-Token': csrfToken(value, KEY) };
};
const call = (path, headers, method = 'POST') => fetch(site.url + path, { method, redirect: 'manual', headers, signal: AbortSignal.timeout(5000) });
async function untilLimited(path, headers, method) {
  const statuses = [];
  for (let i = 0; i < 40; i += 1) {
    const response = await call(path, headers, method);
    statuses.push(response.status);
    if (response.status === 429) {
      assert.ok(Number(response.headers.get('retry-after')) > 0);
      return statuses;
    }
  }
  return statuses;
}

test('each limited route answers 429 after its limit per address, and per signed-in user', async () => {
  // Per address: each route from its own forwarded address, until 429.
  const cases = [['/auth/callback', 'GET', 'callback'], ['/account/checkout', 'POST', 'checkout'], ['/account/portal', 'POST', 'portal'], ['/account/delete', 'POST', 'delete']];
  for (const [i, [path, method, route]] of cases.entries()) {
    const statuses = await untilLimited(path, { 'X-Forwarded-For': `9.9.9.${i}` }, method);
    assert.equal(statuses.length, LIMITS[route].ip + 1, `${path}: 429 after ${LIMITS[route].ip}`);
    assert.ok(statuses.slice(0, -1).every((s) => s !== 429), path);
    // Another address is not affected.
    assert.notEqual((await call(path, { 'X-Forwarded-For': `8.8.8.${i}` }, method)).status, 429, `${path}: another address`);
  }
  // Per user: one signed-in user from many addresses is stopped at the user limit.
  for (const route of ['checkout', 'portal', 'delete']) {
    const user = session();
    const statuses = [];
    for (let i = 0; i <= LIMITS[route].user; i += 1) {
      statuses.push((await call(`/account/${route}`, { ...user, 'X-Forwarded-For': `7.7.${i}.${route.length}` })).status);
    }
    assert.equal(statuses.at(-1), 429, `${route}: user limit`);
    assert.ok(statuses.slice(0, -1).every((s) => s !== 429), `${route}: under the user limit`);
  }
});
