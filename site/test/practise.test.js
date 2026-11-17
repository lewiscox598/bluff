// Practise mode on the website (task P4-21), against the production build. One test per risk: the page or
// its routes reachable while hidden; the microphone or the API allowed on any other page; the token flow
// looping, or keeping a token for someone other than the signed-in user; the token handed out without this
// site's origin and CSRF token; a kept token readable or alterable; the worklet drifting from the extension's.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { AUTH } from '../lib/auth-config.js';
import { PRACTISE_AUTH_COOKIE, PRACTISE_COOKIE, TOKEN_SCOPES, openToken, sealToken } from '../lib/practise.js';
import { beginPractiseToken, completePractiseToken } from '../lib/server.js';
import { SESSION_COOKIE, csrfToken, newSession, seal } from '../lib/session.js';
import { startSite } from './server.js';

const KEY = crypto.randomBytes(32).toString('base64');
process.env.SESSION_KEY = KEY;
process.env.BLUFF_SITE_URL = 'http://127.0.0.1:1'; // the real port below
process.env.BLUFF_API_URL = 'wss://api.example';
const UID = '3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';
const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const OID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

let site;
before(async () => { site = await startSite(); process.env.BLUFF_SITE_URL = site.url; });
after(() => site?.close());

const session = () => seal(newSession(UID), KEY);
const get = (path, headers = {}) => fetch(site.url + path, { redirect: 'manual', headers, signal: AbortSignal.timeout(5000) });
const post = (path, headers = {}) => fetch(site.url + path, { method: 'POST', redirect: 'manual', headers, signal: AbortSignal.timeout(5000) });
const signedIn = (more = '') => ({ cookie: `${SESSION_COOKIE}=${session()}${more}` });
// The minimal request the route steps read.
const request = ({ cookies = {}, query = '' } = {}) => ({
  cookies: { get: (name) => (name in cookies ? { value: cookies[name] } : undefined) },
  nextUrl: new URL(`${site.url}/x${query}`),
  headers: new Headers(),
});

test('while BLUFF_PRACTISE is not on, the page and every route are not there, and no page may use the microphone', async () => {
  delete process.env.BLUFF_PRACTISE;
  for (const path of ['/practise', '/practise/token/start', '/practise/token/callback']) assert.equal((await get(path, signedIn())).status, 404, path);
  assert.equal((await post('/practise/token', { ...signedIn(), origin: site.url, 'x-csrf-token': csrfToken(session(), KEY) })).status, 404);
  const page = await get('/practise', signedIn());
  assert.equal(page.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(), display-capture=()');
  assert.doesNotMatch(page.headers.get('content-security-policy'), /api\.example/);
});

test('switched on, only /practise may use the microphone and reach the API, for signed-in users only', async () => {
  process.env.BLUFF_PRACTISE = 'on';
  try {
    const anonymous = await get('/practise');
    assert.ok([303, 307, 308].includes(anonymous.status));
    assert.match(anonymous.headers.get('location'), /\/log-in$/);
    const page = await get('/practise', signedIn());
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('permissions-policy'), 'camera=(), microphone=(self), geolocation=(), display-capture=()');
    assert.match(page.headers.get('content-security-policy'), /connect-src 'self' wss:\/\/api\.example(;|$)/);
    const html = await page.text();
    assert.ok(html.includes('<h1>Practise out loud</h1>'));
    assert.doesNotMatch(html, /\sstyle="/, 'no inline style attributes');
    for (const path of ['/', '/pricing', '/account', '/practise/token/start']) {
      const other = await get(path, signedIn());
      assert.equal(other.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(), display-capture=()', path);
      assert.doesNotMatch(other.headers.get('content-security-policy'), /api\.example/, path);
    }
  } finally { delete process.env.BLUFF_PRACTISE; }
});

test('the token flow asks for the API scope silently, falls back once to an interactive sign-in, and keeps a token only for the signed-in user', async () => {
  const env = { BLUFF_PRACTISE: 'on' };
  const asked = [];
  const client = {
    getAuthCodeUrl: async (params) => { asked.push(params); return 'https://bluffauth.ciamlogin.com/authorize'; },
    acquireTokenByCode: async (params) => ({
      idTokenClaims: { nonce: params.nonce, aud: AUTH.siteClientId, tid: AUTH.tenantId, iss: AUTH.issuer, oid: OID },
      accessToken: 'header.payload.signature', expiresOn: new Date(Date.now() + 3600 * 1000), scopes: params.scopes,
    }),
  };
  const deps = { env, client, key: KEY, redirectUri: `${site.url}/practise/token/callback`, log: () => {} };

  // Not signed in: to the log-in page. Signed in: silently, then interactively.
  assert.equal((await beginPractiseToken(request(), deps)).location, '/log-in');
  const silent = await beginPractiseToken(request({ cookies: { [SESSION_COOKIE]: session() } }), deps);
  assert.equal(asked[0].prompt, 'none');
  assert.deepEqual(asked[0].scopes, TOKEN_SCOPES);
  assert.ok(TOKEN_SCOPES.includes(AUTH.apiScope));
  assert.equal(asked[0].redirectUri, `${site.url}/practise/token/callback`);
  const authCookie = silent.setCookies[0].match(new RegExp(`^${PRACTISE_AUTH_COOKIE}=([^;]+)`))[1];
  assert.match(authCookie, /^sp\./);
  const interactive = await beginPractiseToken(request({ cookies: { [SESSION_COOKIE]: session() }, query: '?interactive=1' }), deps);
  assert.equal(asked[1].prompt, undefined);
  assert.match(interactive.setCookies[0], new RegExp(`^${PRACTISE_AUTH_COOKIE}=ip\\.`));

  // The tenant cannot do it silently: once to the interactive sign-in, and never round again.
  const needs = '?error=login_required&state=x';
  assert.equal((await completePractiseToken(request({ cookies: { [SESSION_COOKIE]: session(), [PRACTISE_AUTH_COOKIE]: authCookie }, query: needs }), deps)).location, '/practise/token/start?interactive=1');
  const iCookie = interactive.setCookies[0].match(/=([^;]+)/)[1];
  assert.equal((await completePractiseToken(request({ cookies: { [SESSION_COOKIE]: session(), [PRACTISE_AUTH_COOKIE]: iCookie }, query: needs }), deps)).location, '/practise?problem=token');

  // A code for the signed-in user: the token kept, encrypted; for another account: refused.
  const state = JSON.parse(Buffer.from(iCookie.slice(3).split('.')[0], 'base64url')).state;
  const ok = await completePractiseToken(request({ cookies: { [SESSION_COOKIE]: session(), [PRACTISE_AUTH_COOKIE]: iCookie }, query: `?code=abc&state=${state}` }), { ...deps, userFor: async () => UID });
  assert.equal(ok.location, '/practise');
  const kept = ok.setCookies[1].match(new RegExp(`^${PRACTISE_COOKIE}=([^;]+); Path=/; Max-Age=(\\d+); HttpOnly; Secure; SameSite=Lax$`));
  assert.ok(kept, 'HttpOnly, Secure, SameSite=Lax');
  assert.ok(Number(kept[2]) > 3500 && Number(kept[2]) <= 3600, 'an hour at most');
  assert.ok(!kept[1].includes('header.payload'), 'the token is not readable in the cookie');
  assert.equal(openToken(kept[1], KEY).token, 'header.payload.signature');
  const other = await completePractiseToken(request({ cookies: { [SESSION_COOKIE]: session(), [PRACTISE_AUTH_COOKIE]: iCookie }, query: `?code=abc&state=${state}` }), { ...deps, userFor: async () => OTHER });
  assert.equal(other.location, '/practise?problem=token');
  assert.equal(other.setCookies.length, 1, 'nothing kept');
});

test('the page gets the kept token only from this site, with the CSRF token, for its own user', async () => {
  process.env.BLUFF_PRACTISE = 'on';
  try {
    const exp = Math.floor(Date.now() / 1000) + 1800;
    const mine = sealToken({ uid: UID, token: 'a.b.c', exp }, KEY);
    const headers = (practise, extra = {}) => ({ cookie: `${SESSION_COOKIE}=${session()}; ${PRACTISE_COOKIE}=${practise}`, origin: site.url, 'x-csrf-token': csrfToken(session(), KEY), ...extra });
    assert.deepEqual(await (await post('/practise/token', headers(mine))).json(), { token: 'a.b.c', expiresAt: exp * 1000 });
    assert.equal((await post('/practise/token', headers(mine, { 'x-csrf-token': 'wrong' }))).status, 403);
    assert.equal((await post('/practise/token', headers(mine, { origin: 'https://evil.example' }))).status, 403);
    const theirs = sealToken({ uid: OTHER, token: 'a.b.c', exp }, KEY);
    assert.deepEqual(await (await post('/practise/token', headers(theirs))).json(), { needsToken: true });
    const old = sealToken({ uid: UID, token: 'a.b.c', exp: Math.floor(Date.now() / 1000) - 1 }, KEY);
    assert.deepEqual(await (await post('/practise/token', headers(old))).json(), { needsToken: true });
    const tampered = `${mine.slice(0, -4)}AAAA`;
    assert.deepEqual(await (await post('/practise/token', headers(tampered))).json(), { needsToken: true });
    assert.equal(openToken(mine, crypto.randomBytes(32).toString('base64')), null, 'another key cannot open it');
  } finally { delete process.env.BLUFF_PRACTISE; }
});

test('the practice worklet is an exact copy of the extension\'s', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  assert.equal(read('../public/practise/pcm-worklet.js'), read('../../extension/pcm-worklet.js'));
});

test('the web app (task P4-09): /listen alone may share a tab, and the token flow returns to it', async () => {
  delete process.env.BLUFF_PRACTISE;
  process.env.BLUFF_WEBAPP = 'on';
  try {
    const listen = await get('/listen', signedIn());
    assert.equal(listen.headers.get('permissions-policy'), 'camera=(), microphone=(self), geolocation=(), display-capture=(self)');
    assert.match(listen.headers.get('content-security-policy'), /connect-src 'self' wss:\/\/api\.example(;|$)/);
    for (const path of ['/', '/practise', '/account']) {
      assert.equal((await get(path, signedIn())).headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(), display-capture=()', path);
    }
    const env = { BLUFF_WEBAPP: 'on' };
    const client = { getAuthCodeUrl: async () => 'https://bluffauth.ciamlogin.com/authorize', acquireTokenByCode: async () => { throw new Error('unused'); } };
    const started = await beginPractiseToken(request({ cookies: { [SESSION_COOKIE]: session() }, query: '?next=listen' }), { env, client, key: KEY, redirectUri: 'x' });
    assert.match(started.setCookies[0], new RegExp(`^${PRACTISE_AUTH_COOKIE}=sl\\.`), 'silent, back to /listen');
    const back = await completePractiseToken(request({ cookies: { [SESSION_COOKIE]: session(), [PRACTISE_AUTH_COOKIE]: started.setCookies[0].match(/=([^;]+)/)[1] }, query: '?error=login_required' }), { env, client, key: KEY, redirectUri: 'x', log: () => {} });
    assert.equal(back.location, '/practise/token/start?interactive=1&next=listen');
    assert.equal((await beginPractiseToken(request({ cookies: { [SESSION_COOKIE]: session() } }), { env: {}, client })).notFound, true, 'both off: no token flow');
  } finally { delete process.env.BLUFF_WEBAPP; }
});
