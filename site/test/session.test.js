// The site's session cookie and CSRF checks (task P3-09b), offline.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import {
  AUTH_COOKIE, SESSION_COOKIE, SESSION_SECONDS, cookie, csrfToken, newSession, postAllowed, seal, sessionUser, unseal,
} from '../lib/session.js';

const KEY = crypto.randomBytes(32).toString('base64');
const OTHER = crypto.randomBytes(32).toString('base64');
const UID = '3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';
const NOW = Date.parse('2026-11-17T01:00:00Z');

test('the session holds only the user ID and expiry, and only an untampered, unexpired one is accepted', () => {
  const session = newSession(UID, NOW);
  assert.deepEqual(Object.keys(session).sort(), ['exp', 'uid']);
  assert.equal(session.exp, Math.floor(NOW / 1000) + SESSION_SECONDS);
  const sealed = seal(session, KEY);
  assert.equal(sessionUser(sealed, KEY, NOW), UID);
  const [body, sig] = sealed.split('.');
  const forged = Buffer.from(JSON.stringify({ uid: '00000000-0000-4000-8000-000000000001', exp: session.exp })).toString('base64url');
  const cases = [
    ['another key', sessionUser(sealed, OTHER, NOW)],
    ['expired', sessionUser(sealed, KEY, (session.exp + 1) * 1000)],
    ['body swapped', sessionUser(`${forged}.${sig}`, KEY, NOW)],
    ['signature cut', sessionUser(`${body}.${sig.slice(0, -2)}`, KEY, NOW)],
    ['extra part', sessionUser(`${sealed}.x`, KEY, NOW)],
    ['empty', sessionUser('', KEY, NOW)],
    ['missing', sessionUser(undefined, KEY, NOW)],
    ['extra field', sessionUser(seal({ ...session, email: 'a@b.c' }, KEY), KEY, NOW)],
    ['not a uuid', sessionUser(seal({ uid: 'admin', exp: session.exp }, KEY), KEY, NOW)],
  ];
  for (const [name, result] of cases) assert.equal(result, null, name);
  assert.throws(() => newSession('admin'), /not a user ID/);
  assert.throws(() => seal(session, 'c2hvcnQ='), /at least 32/);
  assert.equal(unseal(seal({ state: 's', exp: Math.floor(NOW / 1000) + 600 }, KEY), KEY, NOW).state, 's');
});

test('cookies are HttpOnly, Secure, SameSite=Lax, path / and __Host- prefixed', () => {
  for (const name of [SESSION_COOKIE, AUTH_COOKIE]) {
    assert.match(name, /^__Host-/);
    const header = cookie(name, 'v', 60);
    assert.equal(header, `${name}=v; Path=/; Max-Age=60; HttpOnly; Secure; SameSite=Lax`);
    assert.doesNotMatch(header, /Domain=/i, '__Host- cookies must not name a domain');
  }
});

test('a POST needs this site\'s origin and the session\'s own CSRF token', () => {
  const sealed = seal(newSession(UID, NOW), KEY);
  const other = seal(newSession('9f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c', NOW), KEY);
  const site = 'https://bluff-site-3e5ed6.azurewebsites.net';
  const good = { origin: site, siteOrigin: site, cookieValue: sealed, token: csrfToken(sealed, KEY), keyBase64: KEY };
  assert.equal(postAllowed(good), true);
  const cases = [
    ['another origin', { ...good, origin: 'https://evil.example' }],
    ['no origin', { ...good, origin: undefined }],
    ['no token', { ...good, token: undefined }],
    ['another session\'s token', { ...good, token: csrfToken(other, KEY) }],
    ['no session', { ...good, cookieValue: undefined }],
    ['a token made with another key', { ...good, token: csrfToken(sealed, OTHER) }],
  ];
  for (const [name, request] of cases) assert.equal(postAllowed(request), false, name);
});

test('an unresolved Key Vault reference is refused as the session key with a message that says so (task P3-15)', () => {
  const literal = '@Microsoft.KeyVault(SecretUri=https://kv-bluff-3e5ed6.vault.azure.net/secrets/site-session-key)';
  assert.throws(() => seal({ exp: 1 }, literal), /unresolved Key Vault reference/);
});
