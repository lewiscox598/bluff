// The API's sign-in (task P3-14), offline: tokens signed here with jose, in the tenant's form, against a local
// key set; then the API end to end with a stand-in user store.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import WebSocket from 'ws';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, importJWK } from 'jose';
import { AUTH } from './auth-config.js';
import { EXTENSION_ORIGIN, TEST_USER_ID, createApi, createRateLimiter } from './api.js';
import { TokenError, createTokenVerifier } from './token.js';

const OID = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const OTHER_OID = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const PASS = 'a'.repeat(64);

const good = await generateKeyPair('RS256', { extractable: true });
const goodAsPS256 = await importJWK(await exportJWK(good.privateKey), 'PS256');
const stranger = await generateKeyPair('RS256');
// No "alg" on the key, as in the tenant's published keys, so only the verifier's own list limits the algorithm.
const jwk = { ...(await exportJWK(good.publicKey)), kid: 'k1', use: 'sig' };
const keys = createLocalJWKSet({ keys: [jwk] });

async function token({ key = good.privateKey, kid = 'k1', alg = 'RS256', ttl = 3600, nbf, ...claims } = {}) {
  const at = Math.floor(Date.now() / 1000);
  const jwt = new SignJWT({ ver: '2.0', scp: 'audio.stream', oid: OID, ...claims })
    .setProtectedHeader({ alg, kid })
    .setIssuer(claims.iss ?? AUTH.issuer)
    .setAudience(claims.aud ?? AUTH.apiClientId)
    .setIssuedAt(at - 30)
    .setExpirationTime(at + ttl);
  if (nbf !== undefined) jwt.setNotBefore(nbf);
  return jwt.sign(key);
}

// alg "none": a header and payload with no signature, which jose must refuse.
function unsigned() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const at = Math.floor(Date.now() / 1000);
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: AUTH.issuer, aud: AUTH.apiClientId, ver: '2.0', scp: 'audio.stream', oid: OID, exp: at + 3600 })}.`;
}

test('only a token from the tenant, for the API, version 2 with audio.stream, is accepted', async () => {
  const verify = createTokenVerifier({ keys });
  const ok = await verify(await token());
  assert.equal(ok.subject, `entra:${OID}`);
  assert.ok(ok.expiresAt > Date.now());
  assert.equal((await verify(await token({ scp: 'openid audio.stream' }))).subject, `entra:${OID}`, 'other scopes alongside');
  assert.equal((await verify(await token({ ttl: -30 }))).subject, `entra:${OID}`, 'expired within the 60 s skew');
  const cases = [
    ['issuer with the bluffauth host', await token({ iss: 'https://bluffauth.ciamlogin.com/9d348d6b-409c-4c2c-9e03-4f63e0b8b830/v2.0' }), 'claims'],
    ['audience as the App ID URI', await token({ aud: `api://${AUTH.apiClientId}` }), 'claims'],
    ['the extension as audience', await token({ aud: AUTH.clientId }), 'claims'],
    ['version 1', await token({ ver: '1.0' }), 'version'],
    ['no audio.stream', await token({ scp: 'openid' }), 'scope'],
    ['expired beyond the skew', await token({ ttl: -120 }), 'expired'],
    ['not valid yet', await token({ nbf: Math.floor(Date.now() / 1000) + 600 }), 'claims'],
    ['an unknown key', await token({ kid: 'k9' }), 'signature'],
    ['signed by another key', await token({ key: stranger.privateKey }), 'signature'],
    ['alg none', unsigned(), 'malformed'],
    ['PS256 with the right key', await token({ alg: 'PS256', key: goodAsPS256 }), 'malformed'],
    ['HS256', await new SignJWT({ ver: '2.0', scp: 'audio.stream', oid: OID }).setProtectedHeader({ alg: 'HS256' }).setIssuer(AUTH.issuer).setAudience(AUTH.apiClientId).setExpirationTime('1h').sign(new Uint8Array(32)), 'malformed'],
    ['no oid', await token({ oid: undefined }), 'claims'],
    ['not a token', 'hello', 'malformed'],
    ['too long', `${'a'.repeat(9000)}.b.c`, 'malformed'],
  ];
  for (const [name, t, reason] of cases) {
    await assert.rejects(verify(t), (error) => error instanceof TokenError && error.reason === reason, name);
  }
});

// The API with sign-in on: users by subject from a stand-in store.
function server({ testPass = undefined, logs = [], usersMap = new Map(), deleted = new Set() } = {}) {
  const state = { sessions: [], usersMap };
  const s = createApi({
    testPass,
    isEntitled: async () => true,
    usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: { has: async () => true, record: async () => {} },
    startSession: () => { state.sessions.push(1); return { onAudio() {}, onText() {}, close() {} }; },
    limiter: createRateLimiter(),
    log: (l) => logs.push(l),
    verifyToken: createTokenVerifier({ keys }),
    users: {
      forSubject: async (subject) => {
        if (deleted.has(subject)) throw new Error('account deleted'); // as sign_in_user raises it (006)
        if (!usersMap.has(subject)) usersMap.set(subject, crypto.randomUUID());
        return usersMap.get(subject);
      },
    },
    review: { explainFn: async () => ({ items: [], overall: null }), answerFn: async () => '' },
  });
  return { s, state };
}

async function listen(s) {
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return `ws://127.0.0.1:${s.address().port}`;
}

function open(url, first) {
  const ws = new WebSocket(url, { origin: EXTENSION_ORIGIN });
  const messages = [];
  const waiting = [];
  ws.on('open', () => ws.send(JSON.stringify(first)));
  ws.on('message', (d) => { const m = JSON.parse(String(d)); if (waiting.length) waiting.shift()(m); else messages.push(m); });
  ws.on('error', () => {});
  const closed = new Promise((r) => ws.on('close', (code, reason) => r({ code, reason: String(reason) })));
  return { ws, closed, next: () => (messages.length ? Promise.resolve(messages.shift()) : new Promise((r) => waiting.push(r))) };
}

test('a signed-in user listens as themselves; refusals use 4401 and 4403; nothing about the token is logged', async () => {
  const logs = [];
  const { s, state } = server({ logs });
  const url = await listen(s);
  const t = await token();
  const a = open(url, { type: 'auth', token: t });
  assert.equal((await a.next()).type, 'ready');
  assert.equal(state.usersMap.get(`entra:${OID}`) !== undefined, true, 'the user was found by entra:<oid>');
  // The same account cannot listen twice; another account can.
  const twice = open(url, { type: 'auth', token: await token() });
  assert.equal((await twice.closed).code, 4409);
  const other = open(url, { type: 'auth', token: await token({ oid: OTHER_OID }) });
  assert.equal((await other.next()).type, 'ready');
  // A review connection with a token.
  const review = open(url, { type: 'auth', token: t, mode: 'review' });
  assert.equal((await review.next()).mode, 'review');
  for (const [name, first, code] of [
    ['expired', { type: 'auth', token: await token({ ttl: -600 }) }, 4401],
    ['wrong audience', { type: 'auth', token: await token({ aud: AUTH.clientId }) }, 4403],
    ['alg none', { type: 'auth', token: unsigned() }, 4403],
    ['a pass when none is set', { type: 'auth', pass: PASS }, 4503],
  ]) {
    assert.equal((await open(url, first).closed).code, code, name);
  }
  for (const c of [a, other, review]) c.ws.close();
  await Promise.all([a.closed, other.closed, review.closed]);
  s.close();
  assert.equal(state.sessions.length, 2);
  const log = logs.join('\n');
  for (const secret of [t, OID, OTHER_OID, ...state.usersMap.values()]) assert.equal(log.includes(secret), false, 'a token, oid or user ID was logged');
  assert.match(log, /token: ok/);
  assert.match(log, /token: refused \(expired\)/);
  assert.match(log, /token: refused \(claims\)/);
  assert.match(log, /authenticated: signed-in user, entitled/);
});

test('a live connection must renew its token for the same user, or it closes at expiry', async () => {
  const { s } = server();
  const url = await listen(s);
  // About to expire (61 s, within the skew), so the API would close it at once without a renewal.
  const short = await token({ ttl: -59 });
  const c = open(url, { type: 'auth', token: short });
  assert.equal((await c.next()).type, 'ready');
  assert.deepEqual(await Promise.race([c.closed, new Promise((r) => setTimeout(() => r('still open'), 4000))]), { code: 4401, reason: 'token expired' });

  const renewed = open(url, { type: 'auth', token: await token({ ttl: 2 - 60 }) }); // expires in 2 s, after the skew
  assert.equal((await renewed.next()).type, 'ready');
  renewed.ws.send(JSON.stringify({ type: 'auth', token: await token() }));
  const stillOpen = await Promise.race([renewed.closed, new Promise((r) => setTimeout(() => r('open'), 3000))]);
  assert.equal(stillOpen, 'open', 'a renewed token keeps it open past the old expiry');
  renewed.ws.send(JSON.stringify({ type: 'auth', token: await token({ oid: OTHER_OID }) }));
  const after = await Promise.race([renewed.closed, new Promise((r) => setTimeout(() => r({ code: 'still open' }), 3000))]);
  assert.equal(after.code, 4403, 'a token for another user closes it');
  s.close();
});

test('the test pass still works when one is set, and only then', async () => {
  const { s, state } = server({ testPass: PASS });
  const url = await listen(s);
  const c = open(url, { type: 'auth', pass: PASS });
  assert.equal((await c.next()).type, 'ready');
  c.ws.close();
  await c.closed;
  assert.equal((await open(url, { type: 'auth', pass: 'b'.repeat(64) }).closed).code, 4403);
  s.close();
  assert.equal(state.sessions.length, 1);
  assert.equal(TEST_USER_ID, '00000000-0000-4000-8000-000000000001');
});

test('a deleted account\'s still-valid token is refused with 4403 "account deleted", and no user is made (task P3-10c)', async () => {
  const logs = [];
  const { s, state } = server({ logs, deleted: new Set([`entra:${OID}`]) });
  const url = await listen(s);
  for (const mode of [undefined, 'review']) {
    const c = open(url, { type: 'auth', token: await token(), ...(mode ? { mode } : {}) });
    assert.deepEqual(await c.closed, { code: 4403, reason: 'account deleted' }, mode ?? 'listening');
  }
  s.close();
  assert.equal(state.usersMap.size, 0, 'not re-created');
  assert.equal(state.sessions.length, 0);
  assert.match(logs.join('\n'), /token: refused \(account deleted\)/);
  assert.equal(logs.join('\n').includes(OID), false);
});
