// Unit tests for the latency log. No network.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLatencyLog, quoteEnd } from './latency.js';

const word = (text, start, end) => ({ text, start, end, type: 'word' });

test('quoteEnd finds the last word of the quote, ignoring case, punctuation and spacing entries', () => {
  const words = [word('He', 0, 0.2), { text: ' ', start: 0.2, end: 0.25, type: 'spacing' }, word("can't", 0.25, 0.5),
    word('be', 0.5, 0.6), word('trusted.', 0.6, 1.1), word('Next', 1.4, 1.6)];
  assert.equal(quoteEnd(words, "he can't be trusted"), 1.1);
  assert.equal(quoteEnd(words, 'not there'), null);
});

function run(log) {
  // Frame n sent at 1,000,000 + n * 100 + 5 ms, received 2 ms later.
  for (let n = 0; n < 60; n += 1) { log.frameSent(n, 1_000_005 + n * 100); log.frameReceived(n, 1_000_007 + n * 100); }
}

test('a flag from a stable partial gets a full timeline once rendered and committed', () => {
  const lines = [];
  const log = createLatencyLog({ log: (l) => lines.push(l), now: () => 1_006_000 });
  run(log);
  // The quote's last word ends at 2.03 s of audio: frame 20, which filled at 2.1 s, so speech end is 70 ms before it was sent.
  log.partial('he is a fool so', 1_002_200); // Not the whole quote yet.
  log.partial('he is a fool so ignore him and', 1_002_400);
  log.stable('He is a fool so ignore him.', 1_002_900);
  log.flagSent({ id: 1, quote: 'He is a fool so ignore him.', fallacy: 'ad hominem' }, { callStart: 1_003_000, callEnd: 1_003_800, flagSent: 1_003_801 });
  log.rendered(1, 1_003_810, 1_003_830);
  assert.equal(lines.length, 0, 'waits for the word times');
  log.committed('He is a fool so ignore him.', 1_004_500);
  log.words([word('He', 1.0, 1.1), word('is', 1.1, 1.2), word('a', 1.2, 1.3), word('fool', 1.3, 1.6), word('so', 1.6, 1.7),
    word('ignore', 1.7, 1.9), word('him.', 1.9, 2.03)]);
  // A headline with the total, the stages in two halves, and (text shown here) the quote: each a short line,
  // because App Service cuts log lines at about 255 characters.
  assert.equal(lines.length, 4);
  for (const line of lines) assert.ok(line.length < 200, `${line.length} characters: ${line}`);
  const speechEnd = 1_000_005 + 20 * 100 - 70;
  assert.match(lines[0], new RegExp(`^latency: flag 1 "ad hominem" total ${((1_003_830 - speechEnd) / 1000).toFixed(2)} s \\| speech end `));
  assert.match(lines[1], /^latency: flag 1 stages 1\/2: frame sent \+0\.07 \| frame received \+0\.00 \| first partial \+0\.39 \| ready \+0\.50 \| committed \(after the flag/);
  assert.match(lines[2], /^latency: flag 1 stages 2\/2: analyser start \+0\.10 \| analyser end \+0\.80 \| flag sent \+0\.00 \| content received \+0\.01 \| rendered \+0\.02$/);
  assert.equal(lines[3], 'latency: flag 1 quote "He is a fool so ignore him."');

  log.close();
  const total = ((1_003_830 - speechEnd) / 1000).toFixed(2);
  assert.equal(lines[4], 'latency summary: 0 of 1 flags retracted');
  assert.equal(lines[5].startsWith(`latency summary: 1 flags, speech end to render median ${total} s, p90 ${total} s, worst ${total} s`), true);
  assert.ok(lines.some((l) => /analyser end: median 0\.80 s/.test(l)));
});

test('a flag that never renders is logged as incomplete at close and left out of the summary', () => {
  const lines = [];
  const log = createLatencyLog({ log: (l) => lines.push(l), now: () => 1_006_000 });
  run(log);
  log.flagSent({ id: 7, quote: 'either this or that', fallacy: 'false dilemma' }, { callStart: 1, callEnd: 2, flagSent: 3 });
  log.close();
  assert.match(lines[0], /^latency: flag 7 INCOMPLETE "false dilemma" total - s \| speech end not found in the word timestamps$/);
  assert.match(lines[1], /^latency: flag 7 stages 1\/2: /);
  assert.match(lines[2], /^latency: flag 7 stages 2\/2: /);
  assert.equal(lines[4], 'latency summary: 0 of 1 flags retracted');
  assert.equal(lines[5], 'latency summary: no complete flag timelines');
});
