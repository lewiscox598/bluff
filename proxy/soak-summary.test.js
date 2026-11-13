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
