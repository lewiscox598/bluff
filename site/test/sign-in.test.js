// The site's sign-in routes and account page (task P3-09b), against the production build, offline. The
// tenant, Key Vault and the database are replaced: the routes' behaviour without them, the callback with a
// stand-in client, the cookie flags, CSRF on every POST, and that no code, token or email reaches the log.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import { completeSignIn, beginSignIn } from '../lib/server.js';
import { AUTH } from '../lib/auth-config.js';
import { AUTH_COOKIE, SESSION_COOKIE, csrfToken, newSession, seal, unseal } from '../lib/session.js';
import { startSite } from './server.js';

const KEY = crypto.randomBytes(32).toString('base64');
process.env.SESSION_KEY = KEY;
process.env.BLUFF_SITE_URL = 'http://127.0.0.1:1'; // replaced with the real port below
const UID = '3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';
const OID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

let site;
before(async () => {
  site = await startSite();
  process.env.BLUFF_SITE_URL = site.url;
});
after(() => site?.close());

const get = (path, headers = {}) => fetch(site.url + path, { redirect: 'manual', headers, signal: AbortSignal.timeout(5000) });
const post = (path, { headers = {}, body } = {}) => fetch(site.url + path, { method: 'POST', redirect: 'manual', headers, body, signal: AbortSignal.timeout(5000) });

test('without the tenant credential, sign-up and log-in fall back to the log-in page with a problem, and the account page needs a session', async () => {
  for (const path of ['/auth/sign-up', '/auth/log-in']) {
    const response = await get(path);
    assert.equal(response.status, 303, path);
    assert.equal(new URL(response.headers.get('location')).pathname + new URL(response.headers.get('location')).search, '/log-in?problem=unavailable');
    assert.equal(response.headers.get('strict-transport-security'), 'max-age=63072000; includeSubDomains', `${path} keeps the headers`);
  }
  const account = await get('/account');
  assert.ok([303, 307, 308].includes(account.status), `status ${account.status}`);
  assert.match(account.headers.get('location'), /\/log-in$/);
  const page = await (await get('/log-in?problem=sign-in')).text();
  assert.ok(page.includes('That sign-in did not complete.'));
});

test('every POST needs this site\'s origin and the session\'s CSRF token', async () => {
  const session = seal(newSession(UID), KEY);
  const cookieHeader = `${SESSION_COOKIE}=${session}`;
  const token = csrfToken(session, KEY);
  const signOut = (headers, csrf) => post('/auth/sign-out', { headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: csrf === undefined ? '' : `csrf=${encodeURIComponent(csrf)}` });
  const cases = [
    ['no origin', { Cookie: cookieHeader }, token, 403],
    ['another origin', { Cookie: cookieHeader, Origin: 'https://evil.example' }, token, 403],
    ['no token', { Cookie: cookieHeader, Origin: site.url }, undefined, 403],
    ['a wrong token', { Cookie: cookieHeader, Origin: site.url }, csrfToken(seal(newSession('9f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c'), KEY), KEY), 403],
    ['no session', { Origin: site.url }, token, 403],
  ];
  for (const [name, headers, csrf, status] of cases) assert.equal((await signOut(headers, csrf)).status, status, name);
  const ok = await signOut({ Cookie: cookieHeader, Origin: site.url }, token);
  assert.equal(ok.status, 303);
  assert.match(ok.headers.get('set-cookie'), new RegExp(`^${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`));

  const portal = (headers) => post('/account/portal', { headers });
  assert.equal((await portal({ Cookie: cookieHeader, Origin: site.url })).status, 403, 'portal without the token');
  assert.equal((await portal({ Cookie: cookieHeader, Origin: 'https://evil.example', 'X-CSRF-Token': token })).status, 403, 'portal from elsewhere');
  // With both, it gets past CSRF; billing is off here (no restricted key), so it says so.
  assert.equal((await portal({ Cookie: cookieHeader, Origin: site.url, 'X-CSRF-Token': token })).status, 503);
  // Checkout (task P3-14) has the same guards.
  const checkout = (headers) => post('/account/checkout', { headers });
  assert.equal((await checkout({ Cookie: cookieHeader, Origin: site.url })).status, 403, 'checkout without the token');
  assert.equal((await checkout({ Cookie: cookieHeader, Origin: 'https://evil.example', 'X-CSRF-Token': token })).status, 403, 'checkout from elsewhere');
  assert.equal((await checkout({ Origin: site.url, 'X-CSRF-Token': token })).status, 403, 'checkout without a session');
  assert.equal((await checkout({ Cookie: cookieHeader, Origin: site.url, 'X-CSRF-Token': token })).status, 503);
  // Deleting the account (task P3-10c): the same guards, and the typed confirmation in the body.
  const confirmed = JSON.stringify({ confirm: 'DELETE' });
  const remove = (headers, body = confirmed) => post('/account/delete', { headers: { 'Content-Type': 'application/json', ...headers }, body });
  assert.equal((await remove({ Cookie: cookieHeader, Origin: site.url })).status, 403, 'delete without the token');
  assert.equal((await remove({ Cookie: cookieHeader, Origin: 'https://evil.example', 'X-CSRF-Token': token })).status, 403, 'delete from elsewhere');
  assert.equal((await remove({ Origin: site.url, 'X-CSRF-Token': token })).status, 403, 'delete without a session');
  for (const body of ['{}', JSON.stringify({ confirm: 'delete' }), 'DELETE', '']) {
    assert.equal((await remove({ Cookie: cookieHeader, Origin: site.url, 'X-CSRF-Token': token }, body)).status, 400, `not confirmed: ${body}`);
  }
  // Past every guard it reads the subscription; with no database here that fails, so nothing is deleted
  // and the session is kept.
  const past = await remove({ Cookie: cookieHeader, Origin: site.url, 'X-CSRF-Token': token });
  assert.equal(past.status, 500);
  assert.equal(past.headers.get('set-cookie'), null);
  const deleted = await get('/account/deleted');
  assert.equal(deleted.status, 200);
  assert.ok((await deleted.text()).includes('removed by hand within a month'));
  assert.ok((await (await get('/log-in?problem=deleted')).text()).includes('This account is being deleted.'));
});

// A stand-in msal-node client, as in auth.test.js.
const fakeClient = (claims = {}) => ({
  getAuthCodeUrl: async (r) => `${AUTH.authority}oauth2/v2.0/authorize?state=${r.state}&prompt=${r.prompt ?? ''}`,
  acquireTokenByCode: async (r) => ({ accessToken: 'SECRET-ACCESS-TOKEN', idToken: 'SECRET-ID-TOKEN', idTokenClaims: { aud: AUTH.siteClientId, tid: AUTH.tenantId, iss: AUTH.issuer, oid: OID, nonce: r.nonce, email: 'person@example.com', ...claims } }),
});

test('the callback sets a session holding only the user ID, clears the sign-in cookie, and logs nothing secret', async () => {
  const client = fakeClient();
  const deps = { client, key: KEY, redirectUri: 'https://site.example/auth/callback' };
  const started = await beginSignIn(true, deps);
  assert.match(started.location, /prompt=create/);
  const authValue = started.setCookies[0].match(new RegExp(`^${AUTH_COOKIE}=([^;]+);`))[1];
  assert.match(started.setCookies[0], /; Path=\/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/);
  const { state } = unseal(authValue, KEY);

  const lines = [];
  const subjects = [];
  const done = await completeSignIn({ code: 'SECRET-CODE', state }, authValue, {
    ...deps, log: (l) => lines.push(l), userFor: async (subject) => { subjects.push(subject); return UID; },
  });
  assert.equal(done.location, '/account');
  assert.deepEqual(subjects, [`entra:${OID}`], 'the user is found by oid, never sub or email');
  assert.match(done.setCookies[0], new RegExp(`^${AUTH_COOKIE}=; Path=/; Max-Age=0;`));
  const sessionValue = done.setCookies[1].match(new RegExp(`^${SESSION_COOKIE}=([^;]+); Path=/; Max-Age=28800; HttpOnly; Secure; SameSite=Lax$`))[1];
  assert.deepEqual(Object.keys(unseal(sessionValue, KEY)).sort(), ['exp', 'uid']);
  assert.equal(unseal(sessionValue, KEY).uid, UID);

  const refused = await completeSignIn({ code: 'SECRET-CODE', state: 'forged' }, authValue, { ...deps, log: (l) => lines.push(l), userFor: async () => UID });
  assert.equal(refused.location, '/log-in?problem=sign-in');
  assert.equal(refused.setCookies.length, 1, 'no session on a refusal');
  const failing = await completeSignIn({ code: 'SECRET-CODE', state }, authValue, { ...deps, log: (l) => lines.push(l), userFor: async () => { throw new Error('database said person@example.com'); } });
  assert.equal(failing.location, '/log-in?problem=sign-in');

  const log = lines.join('\n');
  // The exchange's own line comes first when the code reaches the tenant (task P3-15); a forged state never does.
  // A deleted account (pending its manual removal) is told so, and gets no session (task P3-10c).
  const gone = await completeSignIn({ code: 'SECRET-CODE', state }, authValue, { ...deps, log: (l) => lines.push(l), userFor: async () => { throw new Error('account deleted'); } });
  assert.equal(gone.location, '/log-in?problem=deleted');
  assert.equal(gone.setCookies.length, 1, 'no session for a deleted account');
  assert.deepEqual(lines, ['auth: token exchange ok', 'sign-in: signed in', 'sign-in: refused: state did not match', 'auth: token exchange ok', 'sign-in: failed: Error', 'auth: token exchange ok', 'sign-in: refused: account deleted']);
  for (const secret of ['SECRET-CODE', 'SECRET-ACCESS-TOKEN', 'SECRET-ID-TOKEN', 'person@example.com', OID, UID, authValue]) {
    assert.equal(log.includes(secret), false, `"${secret}" was logged`);
  }
});
