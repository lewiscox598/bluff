// Every absolute URL the site gives the browser is on BLUFF_SITE_URL, never the request's own host
// (live bug, 2026-11-17: behind App Service the request URL is http://0.0.0.0:8080, and the callback sent the
// browser there). Requests here carry Host: 0.0.0.0:8080, as App Service's do.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { billingRoute, checkSiteUrl } from '../lib/server.js';
import { SESSION_COOKIE, csrfToken, newSession, seal } from '../lib/session.js';
import { siteUrl } from '../app/auth/redirect.js';
import { startSite } from './server.js';

const PUBLIC = 'https://bluff-site.example';
const KEY = crypto.randomBytes(32).toString('base64');
process.env.SESSION_KEY = KEY;
process.env.BLUFF_SITE_URL = PUBLIC;

let site;
before(async () => { site = await startSite(); });
after(() => site?.close());

// A request to the local server that says it is for the internal host, as App Service forwards it.
function internal(path, { method = 'GET', headers = {} } = {}) {
  const { port } = new URL(site.url);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: { Host: '0.0.0.0:8080', ...headers } }, (res) => { res.resume(); resolve(res); });
    req.on('error', reject);
    req.end();
  });
}

test('every redirect is on BLUFF_SITE_URL (or the tenant), even when the request names 0.0.0.0:8080', async () => {
  for (const [path, method, ends] of [
    ['/auth/log-in', 'GET', '/log-in?problem=unavailable'], // no tenant credential here, so it falls back
    ['/auth/sign-up', 'GET', '/log-in?problem=unavailable'],
    ['/auth/callback?state=x&code=y', 'GET', '/log-in?problem=sign-in'],
    ['/account', 'GET', '/log-in'],
  ]) {
    const res = await internal(path, { method });
    assert.ok([303, 307, 308].includes(res.statusCode), `${path}: ${res.statusCode}`);
    assert.equal(res.headers.location, `${PUBLIC}${ends}`, path);
  }
  assert.equal(siteUrl('https://bluffauth.ciamlogin.com/x/oauth2/v2.0/authorize?a=1'), 'https://bluffauth.ciamlogin.com/x/oauth2/v2.0/authorize?a=1', 'the tenant is left as it is');
});

test('Stripe\'s success, cancel and return URLs are on BLUFF_SITE_URL, whatever the request URL', async () => {
  const sent = [];
  const stripe = {
    checkout: { sessions: { create: async (p) => { sent.push(p); return { url: 'https://checkout.stripe.com/x' }; } } },
    billingPortal: { sessions: { create: async (p) => { sent.push(p); return { url: 'https://billing.stripe.com/x' }; } } },
  };
  const cookieValue = seal(newSession(crypto.randomUUID()), KEY);
  const request = {
    url: 'http://0.0.0.0:8080/account/checkout',
    cookies: { get: (name) => (name === SESSION_COOKIE ? { value: cookieValue } : undefined) },
    headers: new Headers({ origin: PUBLIC, 'x-csrf-token': csrfToken(cookieValue, KEY), 'x-forwarded-for': '9.9.9.9' }),
  };
  process.env.STRIPE_PRICE_ID = 'price_test';
  await billingRoute('checkout', request, { stripe, subscriptionOf: async () => null, log() {} });
  await billingRoute('portal', request, { stripe, subscriptionOf: async () => ({ status: 'active', stripe_customer_id: 'cus_1' }), log() {} });
  assert.equal(sent.length, 2);
  for (const url of [sent[0].success_url, sent[0].cancel_url, sent[1].return_url]) assert.ok(url.startsWith(`${PUBLIC}/`), url);
});

test('BLUFF_SITE_URL must be the public https origin', () => {
  checkSiteUrl('https://bluff-site-3e5ed6.azurewebsites.net');
  checkSiteUrl('http://127.0.0.1:3000');
  for (const bad of ['', 'bluff-site.example', 'http://bluff-site.example', 'https://bluff-site.example/account', 'https://0.0.0.0:8080', 'http://0.0.0.0:8080']) {
    assert.throws(() => checkSiteUrl(bad), /BLUFF_SITE_URL/, String(bad));
  }
});
