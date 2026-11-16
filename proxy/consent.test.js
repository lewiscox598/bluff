// Consent before listening (plan task 11; security item 7), offline: a real websocket server on 127.0.0.1
// with the consents table replaced by a fake. The risk is audio reaching Scribe, or a session opening,
// before the current notice version is recorded for the user.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { EXTENSION_ORIGIN, TEST_USER_ID, createApi } from './api.js';
import { CONSENT_VERSION } from './consent-version.js';

const PASS = 'consent-test-pass';
const servers = [];
after(() => servers.forEach((s) => s.close()));

async function harness({ failWrite = false, consentTimeoutMs } = {}) {
  const h = { recorded: new Set(), writes: [], sessions: [] };
  const server = createApi({
    testPass: PASS,
    isEntitled: async () => true,
    usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: {
      has: async (userId, version) => h.recorded.has(`${userId}|${version}`),
      record: async (userId, version) => {
        h.writes.push([userId, version]);
        if (failWrite) throw new Error('database down');
        h.recorded.add(`${userId}|${version}`); // a repeat changes nothing, like ON CONFLICT DO NOTHING
      },
    },
    startSession: () => {
      const s = { audio: 0, closed: false };
      h.sessions.push(s);
      return { onAudio: (frame) => { s.audio += frame.length; }, onText() {}, close() { s.closed = true; } };
    },
    log: () => {},
    ...(consentTimeoutMs ? { consentTimeoutMs } : {}),
  });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  h.url = `ws://127.0.0.1:${server.address().port}`;
  return h;
}

// Authenticates, then runs `script(ws, readyMessage, n)` on each ready message (n counts them). Resolves
// with the close code and every ready message received. Closes itself after `holdMs` if still open.
function connect(url, script, holdMs = 300) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { origin: EXTENSION_ORIGIN });
    const readies = [];
    ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', pass: PASS })));
    ws.on('message', (data) => {
      const message = JSON.parse(String(data));
      if (message.type !== 'ready') return;
      readies.push(message.consent);
      script(ws, message, readies.length);
    });
    ws.on('close', (code) => resolve({ code, readies }));
    setTimeout(() => ws.close(1000), holdMs);
  });
}
const consent = (version = CONSENT_VERSION) => JSON.stringify({ type: 'consent', version });
const audio = () => Buffer.alloc(3200);

test('without recorded consent nothing opens: audio, a wrong version, no answer in time and a failed write all close', async () => {
  const cases = [
    ['audio before consent', {}, (ws) => ws.send(audio()), 4412],
    ['a consent for another version', {}, (ws) => ws.send(consent('draft-1999-01-01')), 4412],
    ['no consent in time', { consentTimeoutMs: 100 }, () => {}, 4412],
    ['the consent write fails', { failWrite: true }, (ws) => ws.send(consent()), 4500],
  ];
  for (const [name, options, script, code] of cases) {
    const h = await harness(options);
    const result = await connect(h.url, script);
    assert.equal(result.code, code, name);
    assert.deepEqual(result.readies, [{ version: CONSENT_VERSION, recorded: false }], `${name}: told consent is needed`);
    assert.equal(h.sessions.length, 0, `${name}: no Scribe session opened`);
    assert.equal(h.recorded.size, 0, `${name}: nothing recorded`);
  }
});

test('consent for the current version is recorded for the user, then audio streams; next time no consent is asked', async () => {
  const h = await harness();
  const first = await connect(h.url, (ws, _m, n) => {
    if (n === 1) ws.send(consent());
    if (n === 2) ws.send(audio());
  });
  assert.equal(first.code, 1000, 'still open until the client closed it');
  assert.deepEqual(first.readies, [{ version: CONSENT_VERSION, recorded: false }, { version: CONSENT_VERSION, recorded: true }]);
  assert.deepEqual(h.writes, [[TEST_USER_ID, CONSENT_VERSION]]);
  assert.equal(h.sessions.length, 1);
  assert.equal(h.sessions[0].audio, 3200, 'the audio reached the session after consent');

  const second = await connect(h.url, (ws) => ws.send(audio()));
  assert.equal(second.code, 1000);
  assert.deepEqual(second.readies, [{ version: CONSENT_VERSION, recorded: true }]);
  assert.equal(h.writes.length, 1, 'not asked or written again');
  assert.equal(h.sessions[1].audio, 3200);
});

test('a repeated consent is harmless: sent twice at once and again while listening, it records once and keeps listening', async () => {
  const h = await harness();
  const result = await connect(h.url, (ws, _m, n) => {
    if (n === 1) { ws.send(consent()); ws.send(consent()); }
    if (n === 2) { ws.send(audio()); ws.send(consent()); ws.send(audio()); }
  });
  assert.equal(result.code, 1000);
  assert.equal(h.recorded.size, 1);
  assert.equal(h.writes.length, 1, 'the second arrived while the first was being written, and the third while listening');
  assert.equal(h.sessions.length, 1);
  assert.equal(h.sessions[0].audio, 6400);
});
