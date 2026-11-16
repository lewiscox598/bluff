// Offline tests for usage metering and the limits (plan task 6; security item 8, abuse and cost).
// A real websocket server on 127.0.0.1, with Scribe and Claude replaced by a fake session that reports each
// frame as forwarded, and the database by an in-memory usage store. The minute between checks is shortened
// to 40 ms so that "closes within 60 s" becomes "closes within a few checks".
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { EXTENSION_ORIGIN, TEST_USER_ID, createApi } from './api.js';
import { BYTES_PER_SECOND, DEFAULT_LIMITS, HANGOVER_SECONDS, SILENCE_PEAK, createMeter, createSessionCounter, periodStart } from './limits.js';
import WebSocketLib from 'ws';
import { startSession } from './session.js';

const PASS = 'a'.repeat(64);
const CHECK_MS = 40;
const FRAME = Buffer.alloc(3200); // 100 ms of audio
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const servers = [];
const clients = [];
// Sockets are ended too, so a regression that leaves one open fails the test instead of hanging the run.
after(() => { clients.forEach((ws) => ws.terminate()); servers.forEach((s) => s.close()); });

async function harness({ limits = {}, sessionSlots, billingPeriod } = {}) {
  const h = { entitled: true, failCheck: false, store: new Map(), adds: [], sessions: [], logs: [], audible: null };
  const key = (userId, period) => `${userId}|${period}`;
  h.setUsed = (seconds) => h.store.set(key(TEST_USER_ID, periodStart(Date.now())), seconds);
  h.used = () => h.store.get(key(TEST_USER_ID, periodStart(Date.now()))) ?? 0;
  const server = createApi({
    testPass: PASS,
    isEntitled: async () => { if (h.failCheck) throw new Error('database down'); return h.entitled; },
    usage: {
      secondsUsed: async (userId, period) => h.store.get(key(userId, period)) ?? 0,
      add: async (userId, period, seconds) => {
        h.adds.push(seconds);
        h.store.set(key(userId, period), (h.store.get(key(userId, period)) ?? 0) + seconds);
      },
    },
    consent: { has: async () => true, record: async () => {} },
    startSession: (client, id, { onForwarded }) => {
      const s = { closed: false };
      h.sessions.push(s);
      return { onAudio: (frame) => onForwarded(frame.length, h.audible ? h.audible(frame) : undefined), onText() {}, close() { s.closed = true; } };
    },
    log: (line) => h.logs.push(line),
    limits: { checkIntervalMs: CHECK_MS, ...limits },
    sessionSlots,
    ...(billingPeriod ? { billingPeriod } : {}),
  });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  h.url = `ws://127.0.0.1:${server.address().port}`;
  return h;
}

// Connects with the pass; `ready` resolves true on ready (or false if closed first), `closed` resolves with
// the close code and how long after ready it came. Sends `frames` frames `gapMs` apart after ready.
function connect(url, { frames = 0, gapMs = 0, autoPong = true } = {}) {
  const ws = new WebSocket(url, { origin: EXTENSION_ORIGIN, autoPong });
  clients.push(ws);
  let readyAt = 0;
  let onReady;
  const ready = new Promise((resolve) => { onReady = resolve; });
  const closed = Promise.race([
    new Promise((resolve) => {
      ws.on('close', (code) => { onReady(false); resolve({ code, afterReadyMs: readyAt ? Date.now() - readyAt : null }); });
    }),
    wait(2000).then(() => { onReady(false); return { code: 'still open after 2 s', afterReadyMs: null }; }),
  ]);
  ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', pass: PASS })));
  ws.on('message', async (data) => {
    let message = null;
    try { message = JSON.parse(data); } catch { /* not ready */ }
    if (message?.type !== 'ready' || message.consent?.recorded !== true) return;
    readyAt = Date.now();
    onReady(true);
    for (let i = 0; i < frames && ws.readyState === WebSocket.OPEN; i += 1) {
      ws.send(FRAME);
      if (gapMs) await wait(gapMs);
    }
  });
  ws.on('error', () => {});
  return { ws, ready, closed };
}

test('the usage period is the calendar month in UTC', () => {
  assert.equal(periodStart(Date.UTC(2026, 10, 30, 23, 59, 59)), '2026-11-01');
  assert.equal(periodStart(Date.UTC(2026, 11, 1, 0, 0, 0)), '2026-12-01');
  assert.equal(periodStart(Date.UTC(2027, 0, 31, 12)), '2027-01-01');
});

test('the meter adds whole seconds, rounds up only at the close, retries a failed write and never counts twice', async () => {
  const writes = [];
  let failNext = false;
  const meter = createMeter({
    userId: 'u',
    now: () => Date.UTC(2026, 10, 15),
    add: async (userId, period, seconds) => {
      if (failNext) { failNext = false; throw new Error('database down'); }
      writes.push([userId, period, seconds]);
    },
  });
  meter.count(2.5 * BYTES_PER_SECOND);
  assert.equal(await meter.flush(), 2); // the half second is kept
  failNext = true;
  meter.count(1 * BYTES_PER_SECOND); // 1.5 s pending
  await assert.rejects(meter.flush(), /database down/);
  assert.equal(meter.pendingSeconds, 1.5); // kept for the next write
  meter.count(0.25 * BYTES_PER_SECOND);
  // A periodic flush and the final flush started together: they run one after the other.
  const [periodic, final] = await Promise.all([meter.flush(), meter.flush({ final: true })]);
  assert.deepEqual([periodic, final], [1, 1]); // 1 whole second, then the 0.75 s left rounded up
  assert.equal(await meter.flush({ final: true }), 0);
  assert.deepEqual(writes, [['u', '2026-11-01', 2], ['u', '2026-11-01', 1], ['u', '2026-11-01', 1]]);
});

test('a session writes its usage as it goes and on close, adding up to exactly the audio sent', async () => {
  const h = await harness();
  h.setUsed(100);
  const c = connect(h.url, { frames: 25, gapMs: 12 }); // 2.5 s of audio over about 300 ms
  assert.equal(await c.ready, true);
  await wait(25 * 12 + 3 * CHECK_MS);
  assert.ok(h.adds.length >= 1, 'no periodic write happened while listening');
  c.ws.close(1000);
  await c.closed;
  await wait(50);
  assert.equal(h.used(), 100 + Math.ceil(2.5)); // 2 whole seconds over time, then 0.5 s rounded up at the close

  // With a Stripe billing period, usage is read from and written to that period's row instead (task P3-08).
  const billed = await harness({ billingPeriod: async () => '2026-11-15' });
  billed.store.set(`${TEST_USER_ID}|2026-11-15`, 50);
  const b = connect(billed.url, { frames: 10 });
  assert.equal(await b.ready, true);
  await wait(50);
  b.ws.close(1000);
  await b.closed;
  await wait(50);
  assert.deepEqual([...billed.store.entries()], [[`${TEST_USER_ID}|2026-11-15`, 51]]);
});

test('before Scribe opens: at the cap, a second socket for the account, and the 16th session are refused', async () => {
  // At or over the cap.
  const capped = await harness();
  capped.setUsed(DEFAULT_LIMITS.capSeconds);
  assert.equal((await connect(capped.url).closed).code, 4408);
  assert.equal(capped.sessions.length, 0);

  // A second socket for the same account is refused, and the first keeps listening.
  const h = await harness();
  const first = connect(h.url);
  assert.equal(await first.ready, true);
  assert.equal((await connect(h.url).closed).code, 4409);
  assert.equal(first.ws.readyState, WebSocket.OPEN);
  assert.equal(h.sessions.length, 1);
  // Once the first has closed, the account is free again.
  first.ws.close(1000);
  await first.closed;
  await wait(50);
  const again = connect(h.url);
  assert.equal(await again.ready, true);
  again.ws.close(1000);
  await again.closed;

  // A socket that has silently gone (it never answers pings) frees the account within two checks.
  const silent = connect(h.url, { autoPong: false });
  assert.equal(await silent.ready, true);
  assert.equal((await silent.closed).code, 1006);
  await wait(50);
  const afterSilent = connect(h.url);
  assert.equal(await afterSilent.ready, true);
  afterSilent.ws.close(1000);
  await afterSilent.closed;

  // 15 sessions open for other accounts: the 16th is refused before its session starts, and gets in once
  // one closes.
  const slots = createSessionCounter(DEFAULT_LIMITS.maxSessions);
  for (let i = 0; i < 15; i += 1) assert.equal(slots.tryOpen(), true);
  const busy = await harness({ sessionSlots: slots });
  assert.equal((await connect(busy.url).closed).code, 4529);
  assert.equal(busy.sessions.length, 0);
  slots.release();
  const sixteenth = connect(busy.url);
  assert.equal(await sixteenth.ready, true);
  assert.equal(slots.open, 15);
  sixteenth.ws.close(1000);
  await sixteenth.closed;
  await wait(50);
  assert.equal(slots.open, 14);
});

test('while listening: the cap, a lapsed subscription, a failed check and the session length each close it in time', async () => {
  const cases = [
    // [name, limits, what happens after ready, frames to send, expected code, closes within (ms)]
    ['own audio crosses the cap', { capSeconds: 1, checkIntervalMs: 60000 }, () => {}, 11, 4408, 300],
    ['usage elsewhere reaches the cap', {}, (h) => h.setUsed(DEFAULT_LIMITS.capSeconds), 0, 4408, 3 * CHECK_MS + 100],
    ['the subscription lapses', {}, (h) => { h.entitled = false; }, 0, 4402, 3 * CHECK_MS + 100],
    ['the re-check fails', {}, (h) => { h.failCheck = true; }, 0, 4500, 3 * CHECK_MS + 100],
    ['the session time limit', { maxSessionSeconds: 0.15, checkIntervalMs: 60000 }, () => {}, 0, 4410, 150 + 100],
  ];
  for (const [name, limits, change, frames, code, withinMs] of cases) {
    const h = await harness({ limits });
    const c = connect(h.url, { frames });
    assert.equal(await c.ready, true, name);
    change(h);
    const result = await c.closed;
    assert.equal(result.code, code, name);
    assert.ok(result.afterReadyMs <= withinMs, `${name}: closed after ${result.afterReadyMs} ms`);
    await wait(30);
    assert.equal(h.sessions[0].closed, true, `${name}: session not closed`);
  }
});

// Silence is not counted (option A of the silence design note, 2026-11-17).
const FRAME_BYTES = BYTES_PER_SECOND / 10; // 100 ms
function meterFrames(pattern) {
  const meter = createMeter({ userId: 'u', add: async () => {} });
  for (const audible of pattern) meter.count(FRAME_BYTES, audible);
  return meter;
}
const repeat = (value, frames) => Array(frames).fill(value);

test('only audible time counts, with a 3-second hangover after the last sound', () => {
  assert.equal(SILENCE_PEAK, 0.01);
  assert.equal(HANGOVER_SECONDS, 3);
  const cases = [
    ['a muted tab for 10 minutes', repeat(false, 6000), 0, 600],
    ['10 s of sound', repeat(true, 100), 10, 10],
    ['sound, then 3 s of silence (all counted)', [...repeat(true, 10), ...repeat(false, 30)], 4, 4],
    ['sound, then 3.1 s of silence (the last 0.1 s not)', [...repeat(true, 10), ...repeat(false, 31)], 4, 5],
    ['sound, a long silence, sound again', [...repeat(true, 10), ...repeat(false, 600), ...repeat(true, 10)], 5, 62],
    ['silence first, then sound', [...repeat(false, 50), ...repeat(true, 10)], 1, 6],
  ];
  for (const [name, pattern, metered, streamed] of cases) {
    const { meteredSeconds, streamedSeconds } = meterFrames(pattern).totals;
    assert.deepEqual([meteredSeconds, streamedSeconds], [metered, streamed], name);
  }
  // Speech with 2-second gaps meters continuously: every frame counts.
  const speech = [];
  for (let i = 0; i < 30; i += 1) speech.push(...repeat(true, 20), ...repeat(false, 20));
  const meter = meterFrames(speech);
  assert.equal(meter.pendingSeconds, meter.totals.streamedSeconds);
  // Without the flag a frame counts, as before.
  const plain = createMeter({ userId: 'u', add: async () => {} });
  plain.count(FRAME_BYTES);
  assert.equal(plain.pendingSeconds, 0.1);
});

test('a frame is audible from its peak level, and only audible frames reach the cap', async () => {
  const forwarded = [];
  let relay;
  const client = { readyState: WebSocketLib.OPEN, send: () => {}, close: () => {} };
  const session = startSession(client, 1, {
    write: () => {}, settings: { apiKey: 'unused' },
    relay: (options) => { relay = options; return { push: () => {}, close: () => {} }; },
    run: async () => [],
    onForwarded: (bytes, audible) => forwarded.push([bytes, audible]),
  });
  // 16-bit samples: 327/32768 is just under SILENCE_PEAK (0.01 x 32768 = 327.68) and 328/32768 just over it.
  const frame = (sample) => { const b = Buffer.alloc(FRAME_BYTES); b.writeInt16LE(sample, 0); return b; };
  for (const sample of [0, 327, 328, 19660]) relay.onSent(FRAME_BYTES, frame(sample));
  session.close();
  assert.deepEqual(forwarded.map(([, audible]) => audible), [false, false, true, true]);

  // Through the API: a muted session writes no usage, logs its counts at close, and never reaches the cap.
  const h = await harness({ limits: { capSeconds: 1 } });
  h.audible = () => false;
  const c = connect(h.url, { frames: 30 }); // 3 s of silence against a 1-second cap
  assert.equal(await c.ready, true);
  await wait(30 * 5 + 3 * CHECK_MS);
  c.ws.close(1000);
  const closed = await c.closed;
  await wait(50);
  assert.notEqual(closed.code, 4408, 'silence does not reach the cap');
  assert.equal(h.used(), 0);
  assert.ok(h.logs.some((l) => /^\[\d+\] metered 0 s of 3 s streamed$/.test(l)), h.logs.join(' | '));
});
