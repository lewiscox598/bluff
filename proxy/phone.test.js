// The phone app at the API (task P4-14): a native app sends no Origin header. One test per risk: a connection
// with no Origin let in while the switch is off; the phone reaching practise, the microphone source or the
// test pass; another notice standing in for the phone's; a bad token getting through; and the website's and
// the extension's rules changing when it is on.
import assert from 'node:assert/strict';
import test from 'node:test';
import WebSocket from 'ws';
import { EXTENSION_ORIGIN, createApi, createRateLimiter } from './api.js';
import { CONSENT_VERSION, MIC_CONSENT_VERSION, PHONE_CONSENT_VERSION, PRACTISE_CONSENT_VERSION } from './consent-version.js';
import { TokenError } from './token.js';

const SITE = 'https://site.example';
const PASS = 'a'.repeat(64);
const USER = '22222222-2222-4222-8222-222222222222';
const consents = { asked: [], recorded: [] };
const sessions = [];

function makeServer(overrides = {}) {
  return createApi({
    testPass: PASS,
    siteOrigin: SITE,
    isEntitled: async () => true,
    billingPeriod: async () => null,
    usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: {
      has: async (userId, version) => { consents.asked.push(version); return consents.recorded.includes(version); },
      record: async (userId, version) => { consents.recorded.push(version); },
    },
    startSession: (client, id, options) => { sessions.push(options); return { onAudio: () => {}, onText: () => {}, close: () => {} }; },
    verifyToken: async (token) => {
      if (token !== 'good.token.here') throw new TokenError('signature');
      return { subject: 'entra:00000000-0000-4000-8000-0000000000bb', expiresAt: Date.now() + 3600000 };
    },
    users: { forSubject: async () => USER },
    log: () => {},
    authTimeoutMs: 200,
    limiter: createRateLimiter({ max: 50 }),
    ...overrides,
  });
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `ws://127.0.0.1:${server.address().port}`;
}

// origin undefined: no Origin header at all, as a phone app sends. Messages go one by one as answers arrive.
function run(url, origin, script) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, origin ? { origin } : {});
    const received = [];
    let step = 0;
    const next = () => { if (step < script.length) ws.send(JSON.stringify(script[step++])); else setTimeout(() => ws.close(1000), 30); };
    ws.on('open', next);
    ws.on('message', (data) => { received.push(JSON.parse(String(data))); next(); });
    ws.on('unexpected-response', (_req, res) => resolve({ http: res.statusCode }));
    ws.on('close', (code, reason) => resolve({ code, reason: String(reason), received }));
    ws.on('error', () => {});
  });
}

const token = (extra = {}) => ({ type: 'auth', token: 'good.token.here', ...extra });
const reset = () => { consents.asked.length = 0; consents.recorded.length = 0; sessions.length = 0; };

async function withServer(overrides, body) {
  const server = makeServer(overrides);
  const url = await listen(server);
  try { await body(url); } finally { server.close(); }
}

test('with the phone switch off (the default), a connection with no Origin is refused before any message', async () => {
  await withServer({}, async (url) => {
    assert.deepEqual(await run(url, undefined, [token()]), { http: 403 });
  });
  await withServer({ webapp: true }, async (url) => {
    assert.deepEqual(await run(url, undefined, [token()]), { http: 403 }, 'the web app switch does not open it');
  });
});

test('with it on, no Origin plus a token listens, with the phone notice only', async () => {
  await withServer({ phone: true }, async (url) => {
    reset();
    consents.recorded.push(CONSENT_VERSION, MIC_CONSENT_VERSION, PRACTISE_CONSENT_VERSION); // none stands in
    const result = await run(url, undefined, [token(), { type: 'consent', version: PHONE_CONSENT_VERSION }]);
    assert.deepEqual(result.received.map((m) => m.consent), [{ version: PHONE_CONSENT_VERSION, recorded: false }, { version: PHONE_CONSENT_VERSION, recorded: true }]);
    assert.deepEqual(consents.asked, [PHONE_CONSENT_VERSION]);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].practise, false);
    reset();
    assert.equal((await run(url, undefined, [token(), { type: 'consent', version: MIC_CONSENT_VERSION }])).code, 4412, 'another version is refused');
    assert.equal(sessions.length, 0);
    assert.equal((await run(url, undefined, [token({ mode: 'review' })])).code, 4412, 'review needs the phone notice too');
    consents.recorded.push(CONSENT_VERSION);
    assert.equal((await run(url, undefined, [token({ mode: 'review' })])).code, 4412, 'the tab notice does not stand in for review');
    consents.recorded.push(PHONE_CONSENT_VERSION);
    const review = await run(url, undefined, [token({ mode: 'review' })]);
    assert.equal(review.received[0].mode, 'review', 'explanations by token too');
  });
});

test('with it on, no Origin may not use the test pass, practise, the microphone source, or a bad token', async () => {
  await withServer({ phone: true }, async (url) => {
    reset();
    for (const [what, message, code] of [
      ['the test pass', { type: 'auth', pass: PASS }, 4401],
      ['practise', token({ mode: 'practise' }), 4400],
      ['the website\'s microphone source', token({ source: 'mic' }), 4400],
      ['a token that fails the check', { type: 'auth', token: 'bad.token.here' }, 4403],
      ['no auth first', { type: 'consent', version: PHONE_CONSENT_VERSION }, 4401],
    ]) assert.equal((await run(url, undefined, [message])).code, code, what);
    assert.equal(sessions.length, 0, 'no session started');
  });
});

test('with it on, the extension, the website and other origins are as before', async () => {
  await withServer({ phone: true }, async (url) => {
    reset();
    const extension = await run(url, EXTENSION_ORIGIN, [{ type: 'auth', pass: PASS }]);
    assert.equal(extension.received[0].consent.version, CONSENT_VERSION, 'the extension keeps the tab notice and its pass');
    assert.equal((await run(url, SITE, [token()])).code, 4400, 'the website still only practises without the web app');
    assert.equal((await run(url, SITE, [token({ mode: 'practise' })])).received[0].consent.version, PRACTISE_CONSENT_VERSION);
    assert.deepEqual(await run(url, 'https://evil.example', [token()]), { http: 403 });
    assert.deepEqual(await run(url, 'null', [token()]), { http: 403 }, 'a sandboxed page\'s "null" origin is not "no Origin"');
  });
  assert.notEqual(PHONE_CONSENT_VERSION, MIC_CONSENT_VERSION);
});
