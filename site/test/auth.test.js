// The site's sign-in flow (task P3-09b), offline, with a stand-in msal-node client: state, nonce and PKCE,
// prompt=create only for sign-up, and the checks on the ID token.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { AUTH } from '../lib/auth-config.js';
import { SignInError, finish, pkce, start } from '../lib/auth.js';
import { unseal } from '../lib/session.js';

const KEY = crypto.randomBytes(32).toString('base64');
const REDIRECT = 'https://bluff-site-3e5ed6.azurewebsites.net/auth/callback';
const OID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

function fakeClient(claims = {}) {
  const calls = { url: [], code: [] };
  return {
    calls,
    getAuthCodeUrl: async (request) => { calls.url.push(request); return `${AUTH.authority}oauth2/v2.0/authorize?state=${request.state}`; },
    acquireTokenByCode: async (request) => {
      calls.code.push(request);
      return { idTokenClaims: { aud: AUTH.siteClientId, tid: AUTH.tenantId, iss: AUTH.issuer, oid: OID, nonce: request.nonce, ...claims } };
    },
  };
}

test('PKCE is S256 of a fresh verifier', () => {
  const { verifier, challenge } = pkce();
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(challenge, crypto.createHash('sha256').update(verifier).digest('base64url'));
  assert.notEqual(pkce().verifier, verifier);
});

test('start asks for a code with state, nonce and an S256 challenge, and prompt=create only for sign-up', async () => {
  for (const signUp of [true, false]) {
    const client = fakeClient();
    const { cookieValue } = await start(client, { redirectUri: REDIRECT, signUp, keyBase64: KEY });
    const [request] = client.calls.url;
    const saved = unseal(cookieValue, KEY);
    assert.equal(request.state, saved.state);
    assert.equal(request.nonce, saved.nonce);
    assert.equal(request.codeChallengeMethod, 'S256');
    assert.equal(request.codeChallenge, crypto.createHash('sha256').update(saved.verifier).digest('base64url'));
    assert.equal(request.redirectUri, REDIRECT);
    assert.equal(request.prompt, signUp ? 'create' : undefined);
    assert.deepEqual(Object.keys(saved).sort(), ['exp', 'nonce', 'state', 'verifier']);
  }
});

test('the callback gives the user\'s oid only for this browser\'s request and a token for this site and tenant', async () => {
  const client = fakeClient();
  const { cookieValue } = await start(client, { redirectUri: REDIRECT, signUp: false, keyBase64: KEY });
  const { state } = unseal(cookieValue, KEY);
  const ok = { query: { code: 'c', state }, cookieValue, redirectUri: REDIRECT, keyBase64: KEY };
  assert.equal(await finish(client, ok), `entra:${OID}`);
  const exchange = client.calls.code[0];
  assert.equal(exchange.codeVerifier, unseal(cookieValue, KEY).verifier, 'the verifier goes with the code');
  assert.equal(exchange.nonce, unseal(cookieValue, KEY).nonce, 'msal-node checks the ID token nonce');

  const later = Date.now() + 11 * 60 * 1000;
  const cases = [
    ['no cookie', { ...ok, cookieValue: undefined }, client, /no sign-in in progress/],
    ['expired cookie', { ...ok, now: later }, client, /no sign-in in progress/],
    ['cookie under another key', { ...ok, keyBase64: crypto.randomBytes(32).toString('base64') }, client, /no sign-in in progress/],
    ['state from another request', { ...ok, query: { code: 'c', state: 'other' } }, client, /state did not match/],
    ['no state', { ...ok, query: { code: 'c' } }, client, /state did not match/],
    ['an error from the tenant', { ...ok, query: { state, error: 'access_denied' } }, client, /refused: access_denied/],
    ['no code', { ...ok, query: { state } }, client, /no code/],
    ['nonce replayed', ok, fakeClient({ nonce: 'old' }), /nonce did not match/],
    ['token for the extension', ok, fakeClient({ aud: AUTH.clientId }), /not for this site/],
    ['another tenant', ok, fakeClient({ tid: '00000000-0000-4000-8000-000000000000' }), /another tenant/],
    ['another issuer', ok, fakeClient({ iss: 'https://bluffauth.ciamlogin.com/x/v2.0' }), /another issuer/],
    ['no oid', ok, fakeClient({ oid: undefined }), /no object ID/],
    ['exchange fails', ok, { acquireTokenByCode: async () => { throw Object.assign(new Error('x'), { errorCode: 'invalid_grant' }); } }, /exchange failed: invalid_grant/],
  ];
  for (const [name, request, c, pattern] of cases) {
    await assert.rejects(finish(c, request), (error) => error instanceof SignInError && pattern.test(error.message), name);
  }
});

test('the token exchange is logged as ok or failed with its error code, and never with a token (task P3-15)', async () => {
  const logs = [];
  const log = (l) => logs.push(l);
  const client = fakeClient();
  const { cookieValue } = await start(client, { redirectUri: REDIRECT, signUp: false, keyBase64: KEY });
  const { state } = unseal(cookieValue, KEY);
  const ok = { query: { code: 'SECRET-CODE', state }, cookieValue, redirectUri: REDIRECT, keyBase64: KEY, log };
  await finish(client, ok);
  const refused = {
    acquireTokenByCode: async () => {
      throw Object.assign(new Error('x'), { errorCode: 'invalid_client', errorMessage: 'AADSTS700027: Client assertion failed signature validation. Trace ID: abc eyJhbGciOi.SECRET' });
    },
  };
  await assert.rejects(finish(refused, ok), /exchange failed: invalid_client AADSTS700027/);
  await assert.rejects(finish({ acquireTokenByCode: async () => { throw new TypeError('fetch failed'); } }, ok), /exchange failed: TypeError/);
  assert.deepEqual(logs, ['auth: token exchange ok', 'auth: token exchange failed (invalid_client AADSTS700027)', 'auth: token exchange failed (TypeError)']);
  assert.equal(/SECRET|eyJ|Trace/.test(logs.join('\n')), false);
});
