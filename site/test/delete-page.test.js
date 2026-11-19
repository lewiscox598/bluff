// The delete-only page for the phone app and Play's deletion link (task P4-17). One test per risk:
// - sign-in sending the browser anywhere but the fixed list (an open redirect): the return is a key sealed in
//   the sign-in cookie, and anything unknown, absolute or taken from the callback's query lands on /account;
// - the page (or the page after deleting) leading on to pricing or payment;
// - signed out, the page not coming back to itself after sign-in;
// - a second copy of the delete flow.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { AUTH } from '../lib/auth-config.js';
import { SIGN_IN_RETURNS, beginSignIn, completeSignIn, returnPath } from '../lib/server.js';
import { AUTH_COOKIE, SESSION_COOKIE, newSession, seal, unseal } from '../lib/session.js';
import { startSite } from './server.js';

const KEY = crypto.randomBytes(32).toString('base64');
process.env.SESSION_KEY = KEY;
process.env.BLUFF_SITE_URL = 'http://127.0.0.1:1';
const UID = '3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';
const OID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

let site;
before(async () => {
  site = await startSite();
  process.env.BLUFF_SITE_URL = site.url;
});
after(() => site?.close());

const get = (path, headers = {}) => fetch(site.url + path, { redirect: 'manual', headers, signal: AbortSignal.timeout(5000) });
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const client = {
  getAuthCodeUrl: async (r) => `${AUTH.authority}oauth2/v2.0/authorize?state=${r.state}`,
  acquireTokenByCode: async (r) => ({ idTokenClaims: { aud: AUTH.siteClientId, tid: AUTH.tenantId, iss: AUTH.issuer, oid: OID, nonce: r.nonce } }),
};
const deps = { client, key: KEY, redirectUri: 'https://site.example/auth/callback', log: () => {}, userFor: async () => UID };

// A whole sign-in: start with this next, come back with this query; where does it land?
async function landing(next, extraQuery = {}) {
  const started = await beginSignIn(false, deps, next);
  const authValue = started.setCookies[0].match(new RegExp(`^${AUTH_COOKIE}=([^;]+);`))[1];
  const { state } = unseal(authValue, KEY);
  return { sealed: unseal(authValue, KEY), done: await completeSignIn({ code: 'c', state, ...extraQuery }, authValue, deps) };
}

test('sign-in returns only to /account or the delete page, never to a URL or path from the request', async () => {
  assert.deepEqual({ ...SIGN_IN_RETURNS }, { delete: '/delete-account' }, 'the fixed list');
  assert.equal(returnPath('delete'), '/delete-account');
  const hostile = [undefined, null, '', 'account', 'Delete', '/delete-account', 'https://evil.example', '//evil.example', '/\\evil.example',
    'javascript:alert(1)', '__proto__', 'constructor', 'toString', 'hasOwnProperty', ['delete'], { delete: 1 }];
  for (const next of hostile) assert.equal(returnPath(next), '/account', JSON.stringify(next));

  assert.equal((await landing('delete')).done.location, '/delete-account');
  for (const next of hostile) {
    const { sealed, done } = await landing(next);
    assert.equal(done.location, '/account', `next ${JSON.stringify(next)}`);
    assert.equal(sealed.next, undefined, 'an unknown key is not even kept');
  }
  // The callback's own query can't choose: only the sealed key counts.
  assert.equal((await landing(undefined, { next: 'delete' })).done.location, '/account');
  assert.equal((await landing('delete', { next: 'https://evil.example' })).done.location, '/delete-account');
  // A changed cookie is refused outright, so the sealed key can't be forged.
  const started = await beginSignIn(false, deps, 'delete');
  const authValue = started.setCookies[0].match(new RegExp(`^${AUTH_COOKIE}=([^;]+);`))[1];
  const { state } = unseal(authValue, KEY);
  const forged = seal({ ...unseal(authValue, KEY), next: 'https://evil.example' }, crypto.randomBytes(32).toString('base64'));
  assert.equal((await completeSignIn({ code: 'c', state }, forged, deps)).location, '/log-in?problem=sign-in');
});

test('signed out, the page goes to sign-in with the delete key; the log-in route keeps the key only through the list', async () => {
  const response = await get('/delete-account');
  assert.ok([303, 307, 308].includes(response.status), `status ${response.status}`);
  assert.equal(response.headers.get('location'), `${site.url}/auth/log-in?next=delete`);
  const route = read('../app/auth/log-in/route.js');
  assert.match(route, /beginSignIn\(false, \{\}, request\.nextUrl\.searchParams\.get\('next'\)\)/);
  // With no tenant credential here, starting sign-in falls back as /auth/log-in always does.
  const started = await get('/auth/log-in?next=https://evil.example');
  assert.equal(new URL(started.headers.get('location')).pathname, '/log-in');
});

test('the page and the page after deleting have no site links, pricing or Subscribe, and use the one delete flow', async () => {
  const cookie = `${SESSION_COOKIE}=${seal(newSession(UID), KEY)}`;
  const page = await get('/delete-account', { Cookie: cookie });
  assert.equal(page.status, 200);
  const deleted = await get('/account/deleted?bare=1');
  assert.equal(deleted.status, 200);
  for (const [name, html] of [['/delete-account', await page.text()], ['/account/deleted?bare=1', await deleted.text()]]) {
    // What is drawn: the body without its scripts (Next's payload carries the layout's not-found fallback, never shown).
    const body = html.split('<body')[1].replace(/<script[\s\S]*?<\/script>/g, '');
    assert.doesNotMatch(body, /<a\s/i, `${name}: no links at all`);
    assert.doesNotMatch(body, /Subscribe|pricing|checkout|£|portal/i, `${name}: nothing about paying`);
    assert.match(body, /removed by hand within a month/, `${name}: says what happens to the sign-in`);
  }
  // The ordinary deleted page keeps its site links.
  assert.match((await (await get('/account/deleted')).text()).split('<body')[1], /<a\s/);
  // One copy of the flow: the page renders the account page's DeleteAccount, which goes to the bare page after.
  const source = read('../app/delete-account/page.jsx');
  assert.match(source, /import \{ DeleteAccount \} from '\.\.\/account\/delete-account\.jsx'/);
  assert.match(source, /<DeleteAccount csrf=\{csrf\} deletedUrl="\/account\/deleted\?bare=1" \/>/);
  assert.doesNotMatch(source, /fetch\(|\/account\/delete'/, 'no second copy of the POST');
  assert.match(read('../app/account/delete-account.jsx'), /window\.location\.assign\(deletedUrl\)/);
});
