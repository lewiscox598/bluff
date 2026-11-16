// Unit tests for the soak summary's blind-time count. No network.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blindStretches } from './soak-summary.js';

const line = (time, text) => `2026-11-13T13:${time}Z [1] ${text}`;

test('blind time runs from the last good call before failures to the next good call; retry lines are not failures', () => {
  const lines = [
    line('20:00.000', 'analyser: window 100 chars, 0 raw flags, 0 kept'),
    line('20:31.000', 'analyser: API error 503, retrying once'),
    line('20:35.000', 'analyser: API error 503: 503 credential validation failed'),
    line('20:45.000', 'analyser: API error 503: 503 status code (no body)'),
    line('21:40.000', 'analyser: window 120 chars, 0 raw flags, 0 kept'),
    line('22:00.000', 'analyser: could not reach the API: reset'),
    line('22:10.000', 'partial: still talking'),
  ];
  const stretches = blindStretches(lines);
  assert.equal(stretches.length, 2);
  assert.deepEqual([stretches[0].seconds, stretches[0].failures], [100, 2]);
  assert.deepEqual([stretches[1].seconds, stretches[1].failures, stretches[1].unended], [30, 1, true]);
  assert.deepEqual(blindStretches([line('20:00.000', 'analyser: window 1 chars')]), []);
});

import { connectionStats, nearMisses } from './soak-summary.js';

test('each connection is judged separately: seconds, sessions, reconnects and failed starts', () => {
  const lines = ['[1] Connected: chrome-extension://x', ...Array(8).fill('[1] frames=10 bytes=32000 peak=0.1'), '2026-11-13T13:52:22.691Z [1] Scribe session 1 started: {}',
    '[2] Connected: chrome-extension://x', '2026-11-13T13:54:40.462Z [2] Scribe session 1 started: {}', ...Array(632).fill('[2] frames=10 bytes=32000 peak=0.1'),
    '2026-11-13T13:58:00.000Z [2] Scribe reconnect: opening session 2; the extension stays connected', '2026-11-13T13:58:00.500Z [2] Scribe session 2 started: {}'];
  assert.deepEqual(connectionStats(lines), [
    { id: 1, seconds: 8, sessions: 1, reconnects: 0, failedStarts: 0 },
    { id: 2, seconds: 632, sessions: 2, reconnects: 1, failedStarts: 0 },
  ]);
});

test('near misses are counted by fallacy and by confidence band', () => {
  const miss = (fallacy, confidence) => `2026-11-13T14:02:26.042Z [2] analyser: below floor: ${JSON.stringify({ quote: 'q', fallacy, confidence })}`;
  const plain = (fallacy, confidence) => `2026-11-16T20:02:26.042Z [3] analyser: below floor: ${fallacy} ${confidence}`;
  const result = nearMisses([miss('ad hominem', 0.65), miss('ad hominem', 0.55), miss('tu quoque', 0.6), miss('straw man', 0.4), '[2] analyser: window 1 chars',
    plain('false dilemma', 0.62), plain('appeal to authority', 0.3)]);
  assert.equal(result.total, 6, 'old lines with the quote and new score-only lines are both counted');
  assert.deepEqual(result.byFallacy, { 'ad hominem': 2, 'tu quoque': 1, 'straw man': 1, 'false dilemma': 1, 'appeal to authority': 1 });
  assert.deepEqual(result.histogram, { 'under 0.5': 2, '0.5 to 0.59': 1, '0.6 to 0.69': 3 });
});
