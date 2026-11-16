// Offline tests for the API's front door (plan task 5; security items 4, 5 and 7 as they apply here).
// A real websocket server on 127.0.0.1 with Scribe and Claude replaced by a fake session, and the
// database by a fake entitlement check. Every refusal must happen before any session starts.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { CONSENT_VERSION } from './consent-version.js';
import { EXTENSION_ORIGIN, MAX_MESSAGE_BYTES, TEST_USER_ID, clientAddress, createApi, createRateLimiter, passMatches } from './api.js';

const PASS = 'a'.repeat(64);
let entitled = true;
let checkFails = false;
const sessions = [];
const checked = [];

function makeServer(overrides = {}) {
  return createApi({
    testPass: PASS,
    isEntitled: async (userId) => { checked.push(userId); if (checkFails) throw new Error('database down'); return entitled; },
    usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: { has: async () => true, record: async () => {} }, // recorded already; consent.test.js covers the rest
    startSession: () => {
      const s = { audio: [], text: [], closed: false };
      sessions.push(s);
      return { onAudio: (f) => s.audio.push(f.length), onText: (m) => s.text.push(m.type), close: () => { s.closed = true; } };
    },
    log: () => {},
    authTimeoutMs: 150,
    limiter: createRateLimiter({ max: 3 }),
    ...overrides,
  });
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `ws://127.0.0.1:${server.address().port}`;
}

// Opens a socket, sends the given messages once open, and resolves with how it ended.
function attempt(url, { origin = EXTENSION_ORIGIN, send = [], path = '', headers = {} } = {}) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url + path, { origin, headers });
    const received = [];
    ws.on('open', () => send.forEach((m) => ws.send(m)));
    ws.on('message', (data) => {
      received.push(String(data));
      if (String(data).includes('"ready"')) setTimeout(() => ws.close(1000), 50);
    });
    ws.on('unexpected-response', (_req, res) => resolve({ http: res.statusCode }));
    ws.on('close', (code, reason) => resolve({ code, reason: String(reason), received }));
    ws.on('error', () => {});
  });
}

let server;
let url;
before(async () => { server = makeServer(); url = await listen(server); });
after(() => server.close());

const auth = (pass) => JSON.stringify({ type: 'auth', pass });

test('the pass comparison is exact and fails closed', () => {
  assert.equal(passMatches(PASS, PASS), true);
  for (const candidate of [PASS.slice(1), `${PASS}a`, 'b'.repeat(64), '', undefined, null, 42]) assert.equal(passMatches(PASS, candidate), false, String(candidate));
  assert.equal(passMatches('', ''), false);
  assert.equal(passMatches(undefined, undefined), false);
});

test('every refusal closes before any session starts', async () => {
  const cases = [
    ['wrong origin', { origin: 'https://evil.example' }, { http: 403 }],
    ['another extension', { origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' }, { http: 403 }],
    ['no auth message (late)', {}, { code: 4401 }],
    ['pass only in the URL', { path: `/?pass=${PASS}` }, { code: 4401 }],
    ['audio before auth', { send: [Buffer.alloc(3200)] }, { code: 4401 }],
    ['another message type first', { send: [JSON.stringify({ type: 'frame', n: 0, at: 1 })] }, { code: 4401 }],
    ['not JSON first', { send: ['hello'] }, { code: 4401 }],
    ['wrong pass', { send: [auth('b'.repeat(64))] }, { code: 4403 }],
    ['oversized message before auth', { send: [Buffer.alloc(MAX_MESSAGE_BYTES + 1)] }, { code: 1009 }],
  ];
  for (const [name, options, expected] of cases) {
    const before = sessions.length;
    const result = await attempt(url, options);
    if (expected.http) assert.equal(result.http, expected.http, name);
    else assert.equal(result.code, expected.code, `${name}: ${JSON.stringify(result)}`);
    assert.equal(sessions.length, before, `${name}: a session started`);
  }
});

test('no subscription, or a failed check, refuses after the pass and before any session', async () => {
  entitled = false;
  const refused = await attempt(url, { send: [auth(PASS)] });
  entitled = true;
  checkFails = true;
  const failed = await attempt(url, { send: [auth(PASS)] });
  checkFails = false;
  assert.deepEqual([refused.code, refused.reason, failed.code], [4402, 'no active subscription', 4500]);
  assert.equal(checked.at(-1), TEST_USER_ID);
  assert.equal(sessions.length, 0);
});

test('a valid pass with a subscription streams; bad or unknown messages after it are refused', async () => {
  const ok = await attempt(url, { send: [auth(PASS)] });
  assert.ok(ok.received.includes(JSON.stringify({ type: 'ready', consent: { version: CONSENT_VERSION, recorded: true } })));
  assert.equal(sessions.length, 1);

  // After ready: audio and the two known text types reach the session; then each bad message closes it.
  const live = (extra) => new Promise((resolve) => {
    const ws = new WebSocket(url, { origin: EXTENSION_ORIGIN });
    ws.on('open', () => ws.send(auth(PASS)));
    ws.on('message', (data) => {
      if (!String(data).includes('"ready"')) return;
      ws.send(Buffer.alloc(3200));
      ws.send(JSON.stringify({ type: 'frame', n: 0, at: 1 }));
      ws.send(JSON.stringify({ type: 'rendered', id: 1, receivedAt: 1, renderedAt: 2 }));
      ws.send(extra);
    });
    ws.on('close', (code) => resolve(code));
    ws.on('error', () => {});
  });
  const outcomes = [
    [JSON.stringify({ type: 'transcript', text: 'x' }), 4400],
    [Buffer.alloc(3201), 4400], // not whole 16-bit samples
    [Buffer.alloc(MAX_MESSAGE_BYTES + 1), 1009],
  ];
  for (const [extra, code] of outcomes) assert.equal(await live(extra), code);
  await new Promise((resolve) => setTimeout(resolve, 100)); // the server sees each close just after the client
  assert.equal(sessions.length, 4);
  for (const s of sessions.slice(1)) {
    assert.deepEqual(s.audio, [3200]);
    assert.deepEqual(s.text, ['frame', 'rendered']);
    assert.equal(s.closed, true);
  }
});

test('repeated wrong passes are rate-limited per address, and no configured pass refuses everything', async () => {
  const limited = makeServer();
  const limitedUrl = await listen(limited);
  const codes = [];
  for (let i = 0; i < 4; i += 1) codes.push((await attempt(limitedUrl, { send: [auth('wrong')] })).code);
  codes.push((await attempt(limitedUrl, { send: [auth(PASS)] })).code); // even the right pass, while blocked
  limited.close();
  assert.deepEqual(codes, [4403, 4403, 4429, 4429, 4429]);

  const unconfigured = makeServer({ testPass: '' });
  const unconfiguredUrl = await listen(unconfigured);
  const result = await attempt(unconfiguredUrl, { send: [auth('')] });
  unconfigured.close();
  assert.equal(result.code, 4503);
});

test('the default limit is 5 wrong passes in 10 minutes, and an address is forgotten 10 minutes after its last', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const limiter = createRateLimiter();
  const tenMinutes = 10 * 60 * 1000;
  for (let i = 0; i < 4; i += 1) limiter.fail('1.2.3.4');
  assert.equal(limiter.blocked('1.2.3.4'), false, '4 wrong passes: not yet blocked');
  limiter.fail('1.2.3.4');
  assert.equal(limiter.blocked('1.2.3.4'), true, '5 wrong passes: blocked');
  limiter.fail('5.6.7.8');
  t.mock.timers.tick(tenMinutes - 1);
  assert.equal(limiter.blocked('1.2.3.4'), true, 'still blocked just inside the window');
  assert.equal(limiter.size(), 2);
  t.mock.timers.tick(1);
  // Neither address is checked again: the timer alone forgets them.
  assert.equal(limiter.size(), 0, 'no address kept after the window');
  assert.equal(limiter.blocked('1.2.3.4'), false);
});

test('behind App Service the rate limit keys on the rightmost forwarded address, never the client-controlled left', async () => {
  const req = (xff, socket = '10.0.0.9') => ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: socket } });
  const cases = [
    [req('203.0.113.7:51234'), true, '203.0.113.7'],
    [req('6.6.6.6, 203.0.113.7:51234'), true, '203.0.113.7'],
    [req('[2001:db8::1]:443'), true, '2001:db8::1'],
    [req('spoof, 2001:db8::2'), true, '2001:db8::2'],
    [req(undefined), true, '10.0.0.9'],
    [req('6.6.6.6, 203.0.113.7:51234'), false, '10.0.0.9'],
  ];
  for (const [request, trust, expected] of cases) assert.equal(clientAddress(request, trust), expected, JSON.stringify([request.headers, trust]));

  // End to end: wrong passes with a different spoofed left entry each time still count against one address.
  const proxied = makeServer({ trustProxy: true });
  const proxiedUrl = await listen(proxied);
  const codes = [];
  for (let i = 0; i < 4; i += 1) {
    codes.push((await attempt(proxiedUrl, { send: [auth('wrong')], headers: { 'x-forwarded-for': `198.51.100.${i}, 203.0.113.7:4000${i}` } })).code);
  }
  // A different real address is not blocked.
  codes.push((await attempt(proxiedUrl, { send: [auth('wrong')], headers: { 'x-forwarded-for': '203.0.113.7, 203.0.113.8:1' } })).code);
  proxied.close();
  assert.deepEqual(codes, [4403, 4403, 4429, 4429, 4403]);

  // The fixed health answer, which deploy.sh waits for.
  const health = await fetch(`${url.replace('ws:', 'http:')}/healthz`);
  assert.deepEqual([health.status, await health.text()], [200, 'ok dev\n']);
});
