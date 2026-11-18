// Sign-in on the phone (task P4-14): the settings match the extension's tenant and API; PKCE is RFC 7636's
// S256; the browser's answer is refused unless it comes back to bluff://auth with our state; and the refresh
// token goes only into the secure store, never anywhere else.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AUTH, API_URL } from '../src/auth-config.ts';
import { REFRESH_KEY, type SecureStore, authMessage, keepRefreshToken, needsRenewal, refreshTokenFrom } from '../src/credentials.ts';
import { authorizeUrl, challengeFor, codeFromRedirect, isScopeRefusal, randomString, refreshRequestBody, tokenRequestBody, tokensFrom } from '../src/pkce.ts';

const sha256 = async (b: Uint8Array) => new Uint8Array(createHash('sha256').update(b).digest());

test('the tenant, the app registration, the API and its address are the extension\'s', () => {
  const ext = readFileSync(new URL('../../extension/auth-config.js', import.meta.url), 'utf8');
  for (const value of [AUTH.tenantId, AUTH.clientId, AUTH.apiScope.replace(/^api:\/\/|\/audio\.stream$/g, '')]) assert.ok(ext.includes(value), value);
  assert.ok(AUTH.authority.startsWith('https://bluffauth.ciamlogin.com/'));
  assert.equal(AUTH.authorizationEndpoint, `${AUTH.authority}oauth2/v2.0/authorize`);
  assert.equal(AUTH.tokenEndpoint, `${AUTH.authority}oauth2/v2.0/token`);
  assert.ok(readFileSync(new URL('../../extension/api-url.js', import.meta.url), 'utf8').includes(`'${API_URL}'`));
  assert.ok(AUTH.scope.split(' ').includes(AUTH.apiScope));
});

test('PKCE: a 43-character verifier and the S256 challenge of RFC 7636 appendix B', async () => {
  const verifier = randomString((n) => new Uint8Array(randomBytes(n)));
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', sha256), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const url = new URL(authorizeUrl({ ...AUTH, challenge: 'c', state: 's' }));
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('redirect_uri'), 'bluff://auth');
  assert.equal(url.searchParams.get('response_type'), 'code');
  const body = new URLSearchParams(tokenRequestBody({ ...AUTH, code: 'k', verifier }));
  assert.equal(body.get('code_verifier'), verifier);
  assert.equal(body.has('client_secret'), false, 'a public client: no secret');
  assert.equal(new URLSearchParams(refreshRequestBody({ ...AUTH, refreshToken: 'r' })).get('grant_type'), 'refresh_token');
});

test('the browser\'s answer is refused from another address, with another state, or with an error', () => {
  assert.equal(codeFromRedirect('bluff://auth?code=abc&state=s1', 's1', AUTH.redirectUri), 'abc');
  assert.throws(() => codeFromRedirect('evil://auth?code=abc&state=s1', 's1', AUTH.redirectUri), /unexpected address/);
  assert.throws(() => codeFromRedirect('bluff://auth/x?code=abc&state=s1', 's1', AUTH.redirectUri), /unexpected address/);
  assert.throws(() => codeFromRedirect('bluff://auth?code=abc&state=other', 's1', AUTH.redirectUri), /state did not match/);
  assert.throws(() => codeFromRedirect('bluff://auth?error=access_denied&state=s1', 's1', AUTH.redirectUri), /access_denied/);
  assert.throws(() => codeFromRedirect('bluff://auth?state=s1', 's1', AUTH.redirectUri), /no code/);
  assert.deepEqual(tokensFrom({ access_token: 'a', expires_in: 3600, refresh_token: 'r' }, 0), { accessToken: 'a', expiresAt: 3600000, refreshToken: 'r' });
  assert.equal(tokensFrom({ access_token: 'a', expires_in: 60 }, 0).refreshToken, null);
  assert.throws(() => tokensFrom({ error: 'invalid_grant' }), /invalid_grant/);
});

test('a refused offline_access is recognised, so sign-in falls back to the API scope alone, not a dead end', () => {
  const refused = (q: string) => { try { codeFromRedirect(`bluff://auth?${q}&state=s`, 's', AUTH.redirectUri); } catch (e) { return e; } return null; };
  assert.equal(isScopeRefusal(refused('error=invalid_scope&error_description=AADSTS70011')), true);
  assert.equal(isScopeRefusal(refused('error=consent_required')), true);
  for (const e of [() => tokensFrom({ error: 'invalid_request', error_description: 'AADSTS65001: consent' })]) assert.throws(e, (err: unknown) => isScopeRefusal(err));
  assert.equal(isScopeRefusal(refused('error=access_denied')), false, 'the person saying no is not retried');
  assert.equal(isScopeRefusal(new Error('Sign-in state did not match')), false);
  const app = readFileSync(new URL('../src/sign-in.ts', import.meta.url), 'utf8');
  assert.match(app, /if \(!isScopeRefusal\(error\)\) throw error;\n\s+return signInWith\(AUTH\.apiScope\);/);
  assert.ok(!AUTH.apiScope.includes('offline_access'));
});

test('only the refresh token is kept, in the secure store, under one key; the socket gets the access token only', async () => {
  const kept = new Map<string, string>();
  const calls: unknown[] = [];
  const store: SecureStore = {
    getItemAsync: async (k) => kept.get(k) ?? null,
    setItemAsync: async (k, v, o) => { calls.push(['set', k, o]); kept.set(k, v); },
    deleteItemAsync: async (k) => { calls.push(['delete', k]); kept.delete(k); },
  };
  await keepRefreshToken(store, 'refresh-1', 4);
  assert.equal(await refreshTokenFrom(store), 'refresh-1');
  assert.deepEqual(calls, [['set', REFRESH_KEY, { keychainAccessible: 4 }]]);
  await keepRefreshToken(store, null);
  assert.equal(await refreshTokenFrom(store), null, 'no refresh token: the old one is removed');
  assert.deepEqual(authMessage('access-1'), { type: 'auth', token: 'access-1' });
  assert.equal(needsRenewal(10 * 60_000, 4 * 60_000), false);
  assert.equal(needsRenewal(10 * 60_000, 5 * 60_000), true);
  const app = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /AsyncStorage|localStorage/, 'nothing kept outside the secure store');
});
