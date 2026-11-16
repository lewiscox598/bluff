// Unit tests for the analyser. No network: the model client is a fake, and time is mocked.
// Run with: npm test

import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import Anthropic from '@anthropic-ai/sdk';
import {
  CONFIDENCE_FLOOR, DEFAULT_RETRY_MS, FALLACIES, MAX_TOKENS, SAME_QUOTE_OVERLAP, wordOverlap, MIN_INTERVAL_MS, SYSTEM_PROMPT, analyse, createAnalyser, normaliseQuote, userMessage, validateFlags,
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
// A fake of the SDK's messages.stream(): respond(params) gives the final message, or throws.
const streamClient = (respond) => ({ messages: { stream: (params) => ({ on() {}, finalMessage: async () => respond(params) }) } });
const fakeClient = (response) => streamClient(async () => response);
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
  const keep = (confidence) => validateFlags([flag({ confidence })], TEXT, new Map()).length === 1;
  assert.equal(keep(0.69), false);
  assert.equal(keep(0.7), true);
  assert.equal(keep(1), true);
  assert.equal(keep(1.2), false);
  assert.equal(keep(Number.NaN), false);
});

test('fixed list: names off the list are rejected, and case is normalised', () => {
  const seen = new Map();
  assert.equal(validateFlags([flag({ fallacy: 'appeal to popularity' })], TEXT, seen, quiet).length, 0);
  assert.equal(validateFlags([flag({ fallacy: 'genetic fallacy' })], TEXT, seen, quiet).length, 0);
  const [kept] = validateFlags([flag({ fallacy: 'Ad Hominem' })], TEXT, seen, quiet);
  assert.equal(kept.fallacy, 'ad hominem');
});

test('quote must appear in the input; case, punctuation and spacing are ignored', () => {
  assert.equal(validateFlags([flag({ quote: 'she never studied at all' })], TEXT, new Map(), quiet).length, 0);
  assert.equal(validateFlags([flag({ quote: '' })], TEXT, new Map(), quiet).length, 0);
  assert.equal(validateFlags([flag({ quote: 'Either we ban cars, or the city  chokes!' , fallacy: 'false dilemma' })], TEXT, new Map(), quiet).length, 1);
  assert.equal(normaliseQuote('  Either we ban CARS, or... '), 'either we ban cars or');
});

test('malformed flags and a missing list produce no flags', () => {
  assert.equal(validateFlags([{ quote: 'she failed maths at school' }, null, 'text'], TEXT, new Map(), quiet).length, 0);
  assert.equal(validateFlags(undefined, TEXT, new Map(), quiet).length, 0);
});

test('dedupe by normalised quote, within a call and across calls', () => {
  const seen = new Map();
  assert.equal(validateFlags([flag(), flag({ quote: 'She failed maths at school.' })], TEXT, seen).length, 1);
  assert.equal(validateFlags([flag()], TEXT, seen).length, 0);
});

test('dedupe also catches a longer or shorter span of a quote already flagged', () => {
  const seen = new Map();
  assert.equal(validateFlags([flag()], TEXT, seen).length, 1);
  assert.equal(validateFlags([flag({ quote: 'You cannot trust her plan, she failed maths at school.' })], TEXT, seen).length, 0, 'longer span');
  assert.equal(validateFlags([flag({ quote: 'failed maths' })], TEXT, seen).length, 0, 'shorter span');
  assert.equal(validateFlags([flag({ quote: 'Either we ban cars or the city chokes', fallacy: 'false dilemma' })], TEXT, seen).length, 1, 'a different sentence still counts');
});

// analyse() with a fake client

test('the already-flagged block lists the seen quotes still in the window, and is left out when there are none', () => {
  assert.equal(userMessage(TEXT, new Map()), `<transcript>\n${TEXT}\n</transcript>`);
  const seen = new Map([[normaliseQuote('She failed maths at school.'), { quote: 'She failed maths at school.', fallacy: 'ad hominem' }], ['a quote that has left the window', { quote: 'A quote that has left the window.', fallacy: 'ad hominem' }]]);
  assert.equal(userMessage(TEXT, seen), `<already_flagged>\n- She failed maths at school.\n</already_flagged>\n<transcript>\n${TEXT}\n</transcript>`);
});

test('analyse sends the already-flagged block, caps max_tokens, and a re-listed old quote is still not repeated', async () => {
  const requests = [];
  const client = streamClient(async (params) => { requests.push(params); return { stop_reason: 'end_turn', parsed_output: { flags: [flag(), flag({ quote: 'Either we ban cars or the city chokes', fallacy: 'false dilemma' })] } }; });
  const seen = new Map([[normaliseQuote('she failed maths at school'), { quote: 'she failed maths at school', fallacy: 'ad hominem' }]]);
  const flags = await analyse({ text: TEXT }, { client, seen, log: quiet });
  assert.deepEqual(flags.map((f) => f.fallacy), ['false dilemma']);
  assert.match(requests[0].messages[0].content, /^<already_flagged>\n- she failed maths at school\n<\/already_flagged>/);
  assert.equal(requests[0].max_tokens, MAX_TOKENS);
  assert.deepEqual(requests[0].thinking, { type: 'disabled' });
  assert.deepEqual(requests[0].system, [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }]);
  assert.ok(MAX_TOKENS < 4096);
  // On the next call both are in the block, and re-listing them gives nothing.
  assert.deepEqual(await analyse({ text: TEXT }, { client, seen, log: quiet }), []);
  assert.match(requests[1].messages[0].content, /- Either we ban cars or the city chokes/);
});

test('with a retry set, a call with no first token in time is aborted and tried once more', async () => {
  const logs = [];
  let attempts = 0;
  const client = { messages: { stream: () => {
    attempts += 1;
    const slow = attempts === 1;
    let listener = null;
    let rejectFirst = null;
    return {
      on: (_name, fn) => { listener = fn; },
      abort: () => rejectFirst?.(Object.assign(new Error('aborted'), { name: 'APIUserAbortError' })),
      finalMessage: () => (slow
        ? new Promise((_resolve, reject) => { rejectFirst = reject; })
        : Promise.resolve().then(() => { listener({ type: 'content_block_delta', delta: { type: 'text_delta' } }); return { stop_reason: 'end_turn', parsed_output: { flags: [flag()] } }; })),
    };
  } } };
  const flags = await analyse({ text: TEXT }, { client, log: (l) => logs.push(l), retryAfterMs: 20 });
  assert.equal(attempts, 2);
  assert.deepEqual(flags, [flag()]);
  assert.ok(logs.includes('analyser: no first token after 20 ms, retrying once'));
});

test('a 5xx or connection error is retried once, and only once; other errors are not retried', async () => {
  const apiError = (status) => Object.assign(Object.create(Anthropic.APIError.prototype), { status, message: `status ${status}` });
  const run = async (errors) => {
    let attempts = 0;
    const logs = [];
    const client = streamClient(async () => {
      attempts += 1;
      if (errors.length) throw errors.shift();
      return { stop_reason: 'end_turn', parsed_output: { flags: [flag()] } };
    });
    const flags = await analyse({ text: TEXT }, { client, log: (l) => logs.push(l) });
    return { attempts, flags, logs };
  };
  const once = await run([apiError(503)]);
  assert.equal(once.attempts, 2);
  assert.deepEqual(once.flags, [flag()]);
  assert.ok(once.logs.includes('analyser: API error 503, retrying once'));
  const twice = await run([apiError(503), apiError(503)]);
  assert.equal(twice.attempts, 2, 'never more than one retry');
  assert.deepEqual(twice.flags, []);
  const connection = await run([Object.assign(Object.create(Anthropic.APIConnectionError.prototype), { message: 'reset' })]);
  assert.equal(connection.attempts, 2);
  const client400 = await run([apiError(400)]);
  assert.equal(client400.attempts, 1, 'a 4xx is not retried');
});

test('candidates below the floor are always logged as a score, with the quote only in debug; out-of-range is logged', () => {
  const logs = [];
  assert.equal(validateFlags([flag({ confidence: 0.65 })], TEXT, new Map(), (l) => logs.push(l), { logNearMisses: true }).length, 0);
  assert.deepEqual(logs, ['analyser: below floor: ad hominem 0.65', 'analyser: near miss: {"quote":"she failed maths at school","fallacy":"ad hominem","confidence":0.65}']);
  // Production (no debug logging): the score only, no quote or explanation.
  const cases = [
    [0.65, ['analyser: below floor: ad hominem 0.65']],
    [0, ['analyser: below floor: ad hominem 0']],
    [1.2, ['analyser: dropped a flag with confidence out of range']],
    [-0.1, ['analyser: dropped a flag with confidence out of range']],
    [Number.NaN, ['analyser: dropped a flag with confidence out of range']],
    [0.7, []],
  ];
  for (const [confidence, expected] of cases) {
    const production = [];
    const kept = validateFlags([flag({ confidence })], TEXT, new Map(), (l) => production.push(l));
    assert.deepEqual(production, expected, String(confidence));
    assert.equal(kept.length, confidence === 0.7 ? 1 : 0, String(confidence));
    for (const line of production) assert.doesNotMatch(line, /maths|school/, 'no quote in production');
  }
});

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
  const failing = (error) => streamClient(async () => { throw error; });
  assert.deepEqual(await analyse({ text: TEXT }, { client: failing(apiError), log }), []);
  assert.deepEqual(await analyse({ text: TEXT }, { client: failing(new SyntaxError('Unexpected token')), log }), []);
  assert.equal(logs.filter((l) => /API error 529: /.test(l)).length, 1);
  assert.equal(logs.filter((l) => l === 'analyser: API error 529, retrying once').length, 1);
  assert.equal(logs.filter((l) => /unusable response/.test(l)).length, 1);
  assert.equal(logs.filter((l) => /stopped with (max_tokens|refusal)/.test(l)).length, 2);
});

test('every completed call logs one line: window, raw and kept flags, timing, tokens, thinking and stop reason', async () => {
  const logs = [];
  await analyse({ text: TEXT }, {
    client: fakeClient({ stop_reason: 'end_turn', usage: { input_tokens: 7300, output_tokens: 200 }, parsed_output: { flags: [flag(), flag({ confidence: 0.5 })] } }),
    log: (l) => logs.push(l),
  });
  await analyse({ text: TEXT }, { client: fakeClient({ stop_reason: 'end_turn', parsed_output: { flags: [] } }), log: (l) => logs.push(l) });
  // The candidate at 0.5 is logged as a score before the call's line (task P3-13).
  assert.equal(logs.shift(), 'analyser: below floor: ad hominem 0.5');
  assert.match(logs[0], new RegExp(`^analyser: window ${TEXT.length} chars, 2 raw flags, 1 kept, \\d+ ms \\(first token -, first text -\\), `
    + 'tokens 7300 in \\(cache read \\?, write \\?\\) 200 out \\(thinking \\?\\), stop end_turn$'));
  assert.match(logs[1], /0 raw flags, 0 kept/);
});

// Stable partials and commits

const recorder = () => {
  const windows = [];
  return { windows, run: async ({ text }) => { windows.push(text); return []; } };
};

test('stable partial text counts as new text and is in the window', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const r = recorder();
    const a = createAnalyser({ onFlags: quiet, log: quiet, run: r.run });
    a.setPartial('Either we ban cars or the city chokes.');
    await flush();
    assert.deepEqual(r.windows, ['Either we ban cars or the city chokes.']);
    mock.timers.tick(5000);
    a.setPartial('Either we ban cars or the city chokes.'); // Same text again: not new.
    await flush();
    assert.equal(r.windows.length, 1);
    a.setPartial('Either we ban cars or the city chokes. That is all.');
    await flush();
    assert.equal(r.windows.length, 2);
    a.close();
  } finally {
    mock.timers.reset();
  }
});

test('a commit that matches the stable partial replaces it without counting as new', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const r = recorder();
    const a = createAnalyser({ onFlags: quiet, log: quiet, run: r.run });
    a.setPartial('Either we ban cars or the city chokes.');
    await flush();
    mock.timers.tick(5000);
    a.addCommitted('Either we ban cars, or the city chokes.'); // Same words, different punctuation.
    mock.timers.tick(5000);
    await flush();
    assert.equal(r.windows.length, 1, 'no second call');
    a.setPartial('Next point.');
    await flush();
    assert.equal(r.windows[1], 'Either we ban cars, or the city chokes. Next point.', 'committed text in the window once, then the new partial');
    a.close();
  } finally {
    mock.timers.reset();
  }
});

test('a commit that adds words beyond the stable partial is new, and the partial is not duplicated', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const r = recorder();
    const a = createAnalyser({ onFlags: quiet, log: quiet, run: r.run });
    a.setPartial('First sentence.');
    await flush();
    mock.timers.tick(5000);
    a.addCommitted('First sentence. And a tail that was never stable');
    await flush();
    assert.deepEqual(r.windows, ['First sentence.', 'First sentence. And a tail that was never stable']);
    a.close();
  } finally {
    mock.timers.reset();
  }
});

test('the same sentence is flagged once, from the partial, and not again from the commit', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const shown = [];
    const sentence = 'Either we ban cars or the city chokes.';
    // The fake model flags the sentence every time it sees it, with the punctuation it was given.
    const client = streamClient(async (p) => {
      const text = p.messages[0].content;
      const quote = text.includes('cars, or') ? 'Either we ban cars, or the city chokes.' : sentence;
      return { stop_reason: 'end_turn', parsed_output: { flags: [flag({ quote, fallacy: 'false dilemma' })] } };
    });
    const a = createAnalyser({ onFlags: (f) => shown.push(...f), log: quiet, run: (input, opts) => analyse(input, { ...opts, client }) });
    a.setPartial(sentence);
    await flush();
    mock.timers.tick(5000);
    a.addCommitted('Either we ban cars, or the city chokes. And then more');
    await flush();
    mock.timers.tick(5000);
    await flush();
    assert.equal(shown.length, 1);
    a.close();
  } finally {
    mock.timers.reset();
  }
});

test('a flag from partial text is retracted, and logged, when its quote leaves a later partial or the commit', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const logs = [];
    const shown = [];
    const retracted = [];
    let calls = 0;
    const run = async () => {
      calls += 1;
      if (calls === 1) return [flag({ quote: 'she failed maths at school' })];
      if (calls === 2) return [flag({ quote: 'Either we ban cars or the city chokes', fallacy: 'false dilemma' })];
      return [];
    };
    const a = createAnalyser({ onFlags: (f) => shown.push(...f), onRetract: (f) => retracted.push(f.id), log: (l) => logs.push(l), run });
    a.setPartial('You cannot trust her plan, she failed maths at school.');
    await flush();
    assert.deepEqual(shown.map((f) => f.id), [1]);
    // The quote is still in the next partial, which carries on past it: no retraction.
    a.setPartial('You cannot trust her plan, she failed maths at school.', 'You cannot trust her plan, she failed maths at school. And');
    assert.deepEqual(retracted, []);
    // Scribe revises the words: the flag is withdrawn at once.
    a.setPartial('You cannot trust her plan, she failed math in school.');
    assert.deepEqual(retracted, [1]);
    assert.ok(logs.includes('analyser: retracted flag 1, its quote is not in the latest partial: "she failed maths at school"'));
    mock.timers.tick(5000);
    a.setPartial('You cannot trust her plan, she failed math in school. Either we ban cars or the city chokes.');
    await flush();
    assert.deepEqual(shown.map((f) => f.id), [1, 2]);
    a.addCommitted('You cannot trust her plan, she failed math in school. Either we ban trucks, or the town goes quiet.');
    assert.deepEqual(retracted, [1, 2]);
    assert.ok(logs.some((l) => l.startsWith('analyser: retracted flag 2, its quote is not in the committed text')));
    a.close();
  } finally {
    mock.timers.reset();
  }
});

test('a retracted quote leaves the dedupe set, so the corrected wording can be flagged again', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const shown = [];
    const run = async ({ text }, { seen }) => validateFlags([flag({ quote: text.includes('maths') ? 'she failed maths at school' : 'she never passed a science exam' })], text, seen);
    const a = createAnalyser({ onFlags: (f) => shown.push(...f), log: quiet, run });
    a.setPartial('You cannot trust her plan, she failed maths at school.');
    await flush();
    a.setPartial('You cannot trust her plan, she never passed a science exam.');
    mock.timers.tick(5000);
    await flush();
    assert.deepEqual(shown.map((f) => f.quote), ['she failed maths at school', 'she never passed a science exam']);
    a.close();
  } finally {
    mock.timers.reset();
  }
});

// Rate limiter and rolling window

test('rate limit: at most one call every 2 s (Lewis, 2026-11-13), and only when there is new text', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const calls = [];
    const analyser = createAnalyser({ onFlags: quiet, log: quiet, run: async ({ text }) => { calls.push({ at: Date.now(), text }); return []; } });
    analyser.addCommitted('one.');
    await flush();
    assert.equal(calls.length, 1);
    assert.equal(MIN_INTERVAL_MS, 2000);
    assert.equal(DEFAULT_RETRY_MS, 2500);

    mock.timers.tick(500);
    analyser.addCommitted('two.');
    analyser.addCommitted('three.');
    await flush();
    assert.equal(calls.length, 1, 'no call before 2 s');
    mock.timers.tick(1499);
    await flush();
    assert.equal(calls.length, 1);
    mock.timers.tick(1);
    await flush();
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[1], { at: 2000, text: 'one. two. three.' });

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

test('British and American spellings normalise to the same form, without merging different words', () => {
  for (const [uk, us] of [['the town centre', 'the town center'], ['colour and honour', 'color and honor'], ['we organise and analyse it', 'we organize and analyze it'],
    ['the catalogue', 'the catalog'], ['a grey programme', 'a gray program'], ['travelled to the theatre', 'traveled to the theater'], ['in defence of the licence', 'in defense of the license']]) {
    assert.equal(normaliseQuote(uk), normaliseQuote(us), uk);
  }
  for (const [a, b] of [['four', 'for'], ['our', 'or'], ['hour', 'hor'], ['genre', 'gener'], ['rise', 'rize']]) {
    assert.notEqual(normaliseQuote(a), normaliseQuote(b), a);
  }
});

test('dedupe treats a respelling or a mostly overlapping quote as the same flag', () => {
  const seen = new Map();
  const text = 'He wants fewer parking spaces in the town centre, so he basically wants to ban cars. Mrs Patel opposes it, so she is clearly not a real resident.';
  assert.equal(validateFlags([flag({ quote: 'He wants fewer parking spaces in the town centre, so he basically wants to ban cars.' })], text, seen).length, 1);
  assert.equal(validateFlags([flag({ quote: 'He wants fewer parking spaces in the town center, so he basically wants to ban cars.' })], text, seen).length, 0, 'respelt');
  assert.equal(validateFlags([flag({ quote: 'Mrs Patel opposes it, so she is clearly not a real resident.', fallacy: 'no true Scotsman' })], text, seen).length, 1);
  assert.equal(SAME_QUOTE_OVERLAP, 0.8);
  assert.ok(wordOverlap(normaliseQuote('Mrs Patella opposes it, so she is clearly not a real resident'), normaliseQuote('Mrs Patel opposes it, so she is clearly not a real resident')) >= SAME_QUOTE_OVERLAP);
});

test('a one-word revision or a respelling in a later partial does not retract a flag; a real change does', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  try {
    const retracted = [];
    const a = createAnalyser({ onFlags: quiet, onRetract: (f) => retracted.push(f.id), log: quiet,
      run: async () => [flag({ quote: 'she basically wants to ban cars from the town centre altogether' })] });
    a.setPartial('So she basically wants to ban cars from the town centre altogether.');
    await flush();
    a.setPartial('So she basically wants to ban cars from the town center altogether.');
    a.setPartial('So she basically wants to ban all cars from the town center altogether.');
    assert.deepEqual(retracted, []);
    a.setPartial('So she wants fewer parking spaces near the market.');
    assert.deepEqual(retracted, [1]);
    a.close();
  } finally {
    mock.timers.reset();
  }
});

test('the prompt allows two consecutive sentences when the fallacy needs both', () => {
  assert.ok(SYSTEM_PROMPT.includes('it may be two consecutive sentences when the fallacy needs both'));
  assert.ok(!SYSTEM_PROMPT.includes('one sentence or less'));
});

test('a two-sentence flag and a flag on either of its sentences, or on the next sentence for the same fallacy, show once', () => {
  const text = 'My opponent wants fewer parking spaces, so she wants to ban cars. A town without cars strands the elderly, so her plan must go. The bridge needs repairs.';
  const first = 'My opponent wants fewer parking spaces, so she wants to ban cars.';
  const second = 'A town without cars strands the elderly, so her plan must go.';
  // Early trigger: the first sentence alone, then the two together.
  let seen = new Map();
  assert.equal(validateFlags([flag({ quote: first, fallacy: 'straw man' })], text, seen).length, 1);
  assert.equal(validateFlags([flag({ quote: `${first} ${second}`, fallacy: 'straw man' })], text, seen).length, 0);
  // The first sentence alone, then the second sentence alone, as the same fallacy.
  seen = new Map();
  assert.equal(validateFlags([flag({ quote: first, fallacy: 'straw man' })], text, seen).length, 1);
  assert.equal(validateFlags([flag({ quote: second, fallacy: 'straw man' })], text, seen).length, 0);
  // Both at once, then one sentence of it.
  seen = new Map();
  assert.equal(validateFlags([flag({ quote: `${first} ${second}`, fallacy: 'straw man' })], text, seen).length, 1);
  assert.equal(validateFlags([flag({ quote: second, fallacy: 'straw man' })], text, seen).length, 0);
  // A different fallacy in the next sentence still counts, and so does the same fallacy further away.
  seen = new Map();
  assert.equal(validateFlags([flag({ quote: first, fallacy: 'straw man' })], text, seen).length, 1);
  assert.equal(validateFlags([flag({ quote: second, fallacy: 'ad hominem' })], text, seen).length, 1);
  seen = new Map();
  assert.equal(validateFlags([flag({ quote: first, fallacy: 'straw man' })], text, seen).length, 1);
  assert.equal(validateFlags([flag({ quote: 'The bridge needs repairs.', fallacy: 'straw man' })], text, seen).length, 1);
});
