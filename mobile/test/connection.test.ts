// The phone against the real API (task P4-14 check: "API tests with no Origin plus a token"). The phone's own
// connection code, over a real websocket that sends no Origin, to proxy/api.js's createApi with the phone switch
// on: it signs in by token, accepts the phone notice, sends nothing before ready, then frames of 3,200 bytes
// each followed by {type:'frame'}; flags come back as cards. With the switch off, the same phone is refused.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { connect, endMessage, type Socket, type Status } from '../src/connection.ts';
import { PHONE_CONSENT_VERSION } from '../src/consent.ts';
import type { Card } from '../src/cards.ts';
// @ts-expect-error: the API is plain JavaScript, with no types.
import { createApi, createRateLimiter } from '../../proxy/api.js';

const WebSocket = createRequire(new URL('../../proxy/package.json', import.meta.url))('ws');

function api(phone: boolean, got: { audio: number[]; text: unknown[]; consents: string[] }) {
  return createApi({
    phone,
    isEntitled: async () => true,
    billingPeriod: async () => null,
    usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: { has: async (_u: string, v: string) => got.consents.includes(v), record: async (_u: string, v: string) => { got.consents.push(v); } },
    startSession: (client: { send(s: string): void }) => ({
      onAudio: (data: Buffer) => {
        got.audio.push(data.length);
        if (got.audio.length === 2) client.send(JSON.stringify({ type: 'flags', flags: [{ id: 7, fallacy: 'straw man', quote: 'So you want no rules at all.', explanation: 'It answers a weaker claim.', confidence: 0.84, label: 'fairly' }, { id: 8 }] }));
      },
      onText: (m: unknown) => { got.text.push(m); },
      close: () => {},
    }),
    verifyToken: async (t: string) => { if (t !== 'phone.access.token') throw Object.assign(new Error('signature'), { reason: 'signature' }); return { subject: 'entra:00000000-0000-4000-8000-0000000000cc', expiresAt: Date.now() + 3600000 }; },
    users: { forSubject: async () => '33333333-3333-4333-8333-333333333333' },
    log: () => {},
    limiter: createRateLimiter({ max: 50 }),
  });
}

async function listenOn(server: { listen(p: number, h: string, cb: () => void): void; address(): { port: number } }) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `ws://127.0.0.1:${server.address().port}`;
}

function run(url: string, acceptedNow: string | null, frames: number) {
  return new Promise<{ statuses: Status[]; cards: Card[]; sent: boolean[] }>((resolve) => {
    const statuses: Status[] = [];
    let cards: Card[] = [];
    const sent: boolean[] = [];
    const conn = connect({
      open: () => new WebSocket(url) as Socket, // ws sends no Origin unless asked: as a phone
      accessToken: 'phone.access.token',
      acceptedNow,
      onCards: (update) => { cards = update(cards); },
      onStatus: (s) => {
        statuses.push(s);
        if (s.kind === 'listening') {
          for (let i = 0; i < frames; i += 1) sent.push(conn.sendFrame(new Int16Array(1600)));
          setTimeout(() => conn.stop(), 150);
        }
        if (s.kind === 'ended' || s.kind === 'consent-needed') setTimeout(() => resolve({ statuses, cards, sent }), 20);
      },
    });
    sent.push(conn.sendFrame(new Int16Array(1600))); // before ready: must not go
  });
}

test('with the phone switch on, no Origin plus a token: the notice, then frames, then cards', async () => {
  const got = { audio: [] as number[], text: [] as unknown[], consents: [] as string[] };
  const server = api(true, got);
  const url = await listenOn(server);
  try {
    const result = await run(url, PHONE_CONSENT_VERSION, 3);
    assert.deepEqual(got.consents, [PHONE_CONSENT_VERSION], 'the phone notice recorded');
    assert.deepEqual(result.sent, [false, true, true, true], 'nothing before ready, then every frame');
    assert.deepEqual(got.audio, [3200, 3200, 3200]);
    assert.deepEqual(got.text.map((m) => (m as { type: string; n: number }).n), [0, 1, 2]);
    assert.ok(got.text.every((m) => (m as { type: string }).type === 'frame'));
    assert.deepEqual(result.statuses.map((s) => s.kind), ['connecting', 'listening', 'ended']);
    assert.equal(result.cards.length, 1, 'the malformed flag is left out');
    assert.deepEqual({ ...result.cards[0], when: null }, { id: 7, title: 'Possible straw man', quote: 'So you want no rules at all.', reason: 'It answers a weaker claim.', sure: 'Fairly sure · 84%', lower: false, when: null });
    // Not accepted now, and not recorded: no audio, and the notice is shown.
    got.consents.length = 0; got.audio.length = 0;
    const plain = await run(url, null, 1);
    assert.equal(plain.statuses.at(-1)?.kind, 'consent-needed');
    assert.deepEqual(got.audio, []);
  } finally { server.close(); }
});

test('with the phone switch off, the same phone is refused before signing in', async () => {
  const got = { audio: [] as number[], text: [] as unknown[], consents: [] as string[] };
  const server = api(false, got);
  const url = await listenOn(server);
  try {
    const result = await run(url, PHONE_CONSENT_VERSION, 1);
    assert.equal(result.statuses.at(-1)?.kind, 'ended');
    assert.deepEqual(got.audio, []);
    assert.deepEqual(got.consents, []);
  } finally { server.close(); }
  assert.equal(endMessage(4408), 'You have reached this month’s listening limit.');
  assert.match(endMessage(4401, 'token expired'), /Sign in again/);
});

test('the phone notice version is the API\'s, and the notice is marked draft', async () => {
  const { PHONE_CONSENT_VERSION: api } = await import('../../proxy/consent-version.js' as string);
  assert.equal(PHONE_CONSENT_VERSION, api);
  assert.match(PHONE_CONSENT_VERSION, /draft/);
  const source = readFileSync(new URL('../src/consent.ts', import.meta.url), 'utf8');
  assert.match(source, /DRAFT WORDING for Lewis and the solicitor/);
  assert.match(source, /doesn’t check facts or detect lies/);
});
