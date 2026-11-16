// Times for flags (task P3-12-pre). No network: Scribe's word messages are written by hand.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import WebSocket from 'ws';
import { validateFlags } from './analyser.js';
import { createFlagTimes, quoteSpan } from './flag-times.js';
import { startSession } from './session.js';

// Scribe-style word list: one entry per word, with spacing entries between, as Scribe sends them.
const timed = (text, start = 0, step = 0.5) => text.split(' ').flatMap((t, i) => [
  { type: 'word', text: t, start: start + i * step, end: start + i * step + 0.4 },
  { type: 'spacing', text: ' ', start: start + i * step + 0.4, end: start + (i + 1) * step },
]);

test('a quote is found in the timed words when it matches, even with the differences Scribe makes', () => {
  const said = 'Well. Either we build the new bridge, or this town has no future. Thank you.';
  const words = timed(said, 10);
  const cases = [
    ['exact words', 'Either we build the new bridge, or this town has no future.', { start: 10.5, end: 16.4 }],
    ['case and punctuation', 'either we build the new bridge or this town has no future', { start: 10.5, end: 16.4 }],
    ['one word revised by Scribe', 'Either we build the new bridges, or this town has no future.', { start: 10.5, end: 16.4 }],
    ['not said at all', 'Every quokka from Zanzibar must be a champion.', null],
    ['too different', 'Either we build a tunnel or the city dies.', null],
    ['empty quote', '', null],
  ];
  for (const [name, quote, expected] of cases) assert.deepEqual(quoteSpan(words, quote), expected, name);
  // Said twice: the latest place is the one the flag came from.
  const twice = timed('No more buses. Fine. No more buses.', 0);
  assert.deepEqual(quoteSpan(twice, 'No more buses.'), { start: 2, end: 3.4 });
  // British and American spellings of the same word match.
  assert.deepEqual(quoteSpan(timed('the town centre is closed'), 'The town center is closed.'), { start: 0, end: 2.4 });
});

test('a flag whose words are committed gets its times on the flag; one from a partial gets them when its words commit', () => {
  const sent = [];
  const times = createFlagTimes({ send: (m) => sent.push(m) });
  times.words(timed('So they want every car off the road by next summer.', 0), 0);
  const [committed] = times.attach([{ id: 1, quote: 'So they want every car off the road by next summer.' }]);
  assert.deepEqual([committed.start, committed.end], [0, 5.4]);

  const [partial] = times.attach([{ id: 2, quote: 'A famous chef told me the bypass is a bad idea.' }]);
  assert.equal('start' in partial, false, 'no times until the words commit');
  times.words(timed('A famous chef told me the bypass is a bad idea.', 6), 0);
  assert.deepEqual(sent, [{ type: 'flag-times', id: 2, start: 6, end: 11.4 }]);
  times.words(timed('Something else entirely.', 13), 0);
  assert.equal(sent.length, 1, 'sent once only');
  assert.equal(times.summary(), 'flag times: 1 at send, 1 later, 0 unmatched');
});

test('word times after a Scribe reconnection carry the session offset', () => {
  const sent = [];
  const times = createFlagTimes({ send: (m) => sent.push(m) });
  times.attach([{ id: 7, quote: 'Allow one extra parking permit and soon the street is gridlocked.' }]);
  // A new Scribe session's times start at 0 again; its first frame was 120.5 s into the capture.
  times.words(timed('Allow one extra parking permit and soon the street is gridlocked.', 0.2), 120.5);
  assert.deepEqual(sent, [{ type: 'flag-times', id: 7, start: 120.7, end: 126.1 }]);
});

test('a quote that cannot be matched, or a retracted flag, gets no times', () => {
  const sent = [];
  const times = createFlagTimes({ send: (m) => sent.push(m) });
  times.attach([{ id: 1, quote: 'Every quokka from Zanzibar must be a champion.' }, { id: 2, quote: 'Nobody mentioned the bypass.' }]);
  times.forget(2); // retracted by the analyser
  times.words(timed('Nobody mentioned the bypass.', 0), 0);
  times.words(timed('Nothing about quokkas here.', 3), 0);
  times.words(timed('Every quokka from Zanzibar must be a champion.', 6), 0); // too late: it gave up
  assert.deepEqual(sent, []);
  assert.equal(times.summary(), 'flag times: 0 at send, 0 later, 1 unmatched');
});

test('in a session, the flags message and a later flag-times message carry the times, and the log only counts', async () => {
  const SPOKEN = 'Zanzibar quokkas always win, so every quokka from Zanzibar must be a champion.';
  const lines = [];
  const sent = [];
  let relay;
  const client = { readyState: WebSocket.OPEN, send: (m) => sent.push(JSON.parse(m)), close: () => {} };
  const session = startSession(client, 1, {
    write: (line) => lines.push(line),
    settings: { intervalMs: 5, retryAfterMs: 0, showText: false, apiKey: 'unused' },
    relay: (options) => { relay = options; return { push: () => {}, close: () => {} }; },
    run: async ({ text }, options) => validateFlags([
      { quote: SPOKEN, fallacy: 'hasty generalisation', explanation: 'One trait is stretched to all.', confidence: 0.9 },
    ], text, options.seen, options.log, {}),
  });
  relay.onPartial(SPOKEN);
  await new Promise((resolve) => setTimeout(resolve, 60)); // flagged from the ready partial, before any word times
  relay.onCommitted(SPOKEN);
  relay.onWords(timed(SPOKEN, 1), 30);
  session.close();
  const flags = sent.find((m) => m.type === 'flags');
  assert.equal(flags.flags.length, 1);
  assert.equal('start' in flags.flags[0], false);
  assert.deepEqual(sent.find((m) => m.type === 'flag-times'), { type: 'flag-times', id: flags.flags[0].id, start: 31, end: 37.4 });
  const log = lines.join('\n');
  assert.match(log, /flag times: 0 at send, 1 later, 0 unmatched/);
  assert.equal(log.includes('quokka'), false);
});
