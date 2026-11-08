// Unit tests for the analyser. No network: the model client is a fake, and time is mocked.
// Run with: npm test

import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import {
  CONFIDENCE_FLOOR, FALLACIES, MIN_INTERVAL_MS, SYSTEM_PROMPT, analyse, createAnalyser, normaliseQuote, validateFlags,
} from './analyser.js';
import { FALLACY_DEFINITIONS, parseFallacies } from './fallacies.js';

const TEXT = 'You cannot trust her plan, she failed maths at school. Either we ban cars or the city chokes.';
const flag = (overrides = {}) => ({
  quote: 'she failed maths at school',
  fallacy: 'ad hominem',
  explanation: 'It attacks the speaker instead of the plan.',
  confidence: 0.9,
  ...overrides,
});
const fakeClient = (response) => ({ messages: { parse: async () => response } });
const quiet = () => {};
const flush = () => new Promise((resolve) => setImmediate(resolve));

// docs/FALLACIES.md, the fixed list and the prompt

test('docs/FALLACIES.md defines exactly the 12 fallacies from HANDOFF.md, in order', () => {
  assert.deepEqual(FALLACIES, [
    'ad hominem', 'straw man', 'false dilemma', 'slippery slope', 'appeal to authority', 'appeal to emotion',
    'circular reasoning', 'hasty generalisation', 'red herring', 'tu quoque', 'no true Scotsman', 'post hoc',
  ]);
  for (const f of FALLACY_DEFINITIONS) assert.ok(f.conditions.length >= 2, `${f.name} needs at least two conditions`);
});

test('the prompt carries every definition, condition and lookalike, and no sources', () => {
  for (const f of FALLACY_DEFINITIONS) {
    assert.ok(SYSTEM_PROMPT.includes(f.definition), f.name);
    assert.ok(SYSTEM_PROMPT.includes(f.notThis), f.name);
    for (const c of f.conditions) assert.ok(SYSTEM_PROMPT.includes(c), f.name);
  }
  assert.ok(!SYSTEM_PROMPT.includes('[IEP]') && !SYSTEM_PROMPT.includes('[SEP]'));
});

test('a section missing its conditions is refused, not silently skipped', () => {
  assert.throws(() => parseFallacies('## made up\n\n**Definition:** x\n\n**Not this fallacy:** y\n'), /made up/);
});

// Validation

test('confidence threshold: under the floor, over 1 or not a number is dropped', () => {
  assert.equal(CONFIDENCE_FLOOR, 0.7);
  const keep = (confidence) => validateFlags([flag({ confidence })], TEXT, new Set()).length === 1;
  assert.equal(keep(0.69), false);
  assert.equal(keep(0.7), true);
  assert.equal(keep(1), true);
  assert.equal(keep(1.2), false);
  assert.equal(keep(Number.NaN), false);
});

test('fixed list: names off the list are rejected, and case is normalised', () => {
  const seen = new Set();
  assert.equal(validateFlags([flag({ fallacy: 'appeal to popularity' })], TEXT, seen, quiet).length, 0);
  assert.equal(validateFlags([flag({ fallacy: 'genetic fallacy' })], TEXT, seen, quiet).length, 0);
  const [kept] = validateFlags([flag({ fallacy: 'Ad Hominem' })], TEXT, seen, quiet);
  assert.equal(kept.fallacy, 'ad hominem');
});

test('quote must appear in the input; case, punctuation and spacing are ignored', () => {
  assert.equal(validateFlags([flag({ quote: 'she never studied at all' })], TEXT, new Set(), quiet).length, 0);
  assert.equal(validateFlags([flag({ quote: '' })], TEXT, new Set(), quiet).length, 0);
  assert.equal(validateFlags([flag({ quote: 'Either we ban cars, or the city  chokes!' , fallacy: 'false dilemma' })], TEXT, new Set(), quiet).length, 1);
  assert.equal(normaliseQuote('  Either we ban CARS, or... '), 'either we ban cars or');
});

test('malformed flags and a missing list produce no flags', () => {
  assert.equal(validateFlags([{ quote: 'she failed maths at school' }, null, 'text'], TEXT, new Set(), quiet).length, 0);
  assert.equal(validateFlags(undefined, TEXT, new Set(), quiet).length, 0);
});

test('dedupe by normalised quote, within a call and across calls', () => {
  const seen = new Set();
  assert.equal(validateFlags([flag(), flag({ quote: 'She failed maths at school.' })], TEXT, seen).length, 1);
  assert.equal(validateFlags([flag()], TEXT, seen).length, 0);
});

// analyse() with a fake client

test('analyse returns validated flags from a good response', async () => {
  const flags = await analyse({ text: TEXT }, {
    client: fakeClient({ stop_reason: 'end_turn', parsed_output: { flags: [flag(), flag({ confidence: 0.5, quote: 'we ban cars' })] } }),
    log: quiet,
  });
  assert.deepEqual(flags, [flag()]);
});

test('analyse returns no flags, and logs, on truncated, refused, empty or failed responses', async () => {
  const logs = [];
  const log = (line) => logs.push(line);
  for (const response of [
    { stop_reason: 'max_tokens', parsed_output: null },
    { stop_reason: 'refusal', parsed_output: null },
    { stop_reason: 'end_turn', parsed_output: null },
  ]) {
    assert.deepEqual(await analyse({ text: TEXT }, { client: fakeClient(response), log }), []);
  }
  const apiError = Object.assign(Object.create(Anthropic.APIError.prototype), { status: 529, message: 'overloaded' });
  const failing = (error) => ({ messages: { parse: async () => { throw error; } } });
  assert.deepEqual(await analyse({ text: TEXT }, { client: failing(apiError), log }), []);
  assert.deepEqual(await analyse({ text: TEXT }, { client: failing(new SyntaxError('Unexpected token')), log }), []);
  assert.equal(logs.length, 5);
  assert.match(logs[3], /API error 529/);
});

// Rate limiter and rolling window

test('rate limit: at most one call every 4 s, and only when there is new text', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const calls = [];
    const analyser = createAnalyser({ onFlags: quiet, log: quiet, run: async ({ text }) => { calls.push({ at: Date.now(), text }); return []; } });
    analyser.addCommitted('one.');
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(MIN_INTERVAL_MS, 4000);

    mock.timers.tick(1000);
    analyser.addCommitted('two.');
    analyser.addCommitted('three.');
    await flush();
    assert.equal(calls.length, 1, 'no call before 4 s');
    mock.timers.tick(2999);
    await flush();
    assert.equal(calls.length, 1);
    mock.timers.tick(1);
    await flush();
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1], { at: 4000, text: 'one. two. three.' });

    mock.timers.tick(20000);
    await flush();
    assert.equal(calls.length, 2, 'no new text, no call');
    analyser.close();
  } finally {
    mock.timers.reset();
  }
});

test('rate limit: one call at a time; text that arrives during a call is analysed after it', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    let finish;
    let calls = 0;
    const analyser = createAnalyser({ onFlags: quiet, log: quiet, run: () => { calls += 1; return new Promise((r) => { finish = r; }); } });
    analyser.addCommitted('one.');
    await flush();
    mock.timers.tick(10000);
    analyser.addCommitted('two.');
    await flush();
    assert.equal(calls, 1, 'still in flight');
    finish([]);
    await flush();
    assert.equal(calls, 2);
    analyser.close();
  } finally {
    mock.timers.reset();
  }
});

test('rolling window drops text older than 30 s but keeps the newest segment', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const texts = [];
    const analyser = createAnalyser({ onFlags: quiet, log: quiet, run: async ({ text }) => { texts.push(text); return []; } });
    analyser.addCommitted('old.');
    await flush();
    mock.timers.tick(31000);
    analyser.addCommitted('new.');
    await flush();
    assert.equal(texts.at(-1), 'new.');
    mock.timers.tick(60000);
    analyser.addCommitted('');
    await flush();
    analyser.close();
  } finally {
    mock.timers.reset();
  }
});

test('flags reach onFlags, and a throwing run never escapes', async () => {
  const got = [];
  const analyser = createAnalyser({ onFlags: (f) => got.push(...f), log: quiet, run: async () => [flag()] });
  analyser.addCommitted('x');
  await flush();
  assert.equal(got.length, 1);
  analyser.close();
  const broken = createAnalyser({ onFlags: quiet, log: quiet, run: async () => { throw new Error('boom'); } });
  broken.addCommitted('x');
  await flush();
  broken.close();
});
