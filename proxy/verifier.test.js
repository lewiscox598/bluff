// The two-stage analyser (task P3-13d; verifier.js, analyser.js check): off by default, the settings, the
// request, the timeout with one retry, the hourly ceiling, the fallback to the 0.7 rule, labels from the
// verdict, dedupe that keeps "not" verdicts, and retraction while a flag is being checked. Fake model only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONFIDENCE_FLOOR, createAnalyser } from './analyser.js';
import { createCallBudget } from './review.js';
import { REASON_WORDS, VERIFIER_KINDS_PROMPT, VERIFIER_PROMPT, createVerifier, decide, fitReason, verifierSettings } from './verifier.js';
import { VERIFIER_PROMPT as EVAL_PROMPT } from './eval/verify-candidates.js';

const FLAG = { id: 1, quote: 'Either we build it or the town dies.', fallacy: 'false dilemma', explanation: 'Only two options.', confidence: 0.62 };

test('off by default; a floor below 0.7 needs a verifier; bad values stop the start', () => {
  assert.deepEqual(verifierSettings({}), { mode: 'off', model: null, floor: CONFIDENCE_FLOOR });
  assert.deepEqual(verifierSettings({ BLUFF_VERIFIER: 'sonnet', BLUFF_PROPOSER_FLOOR: '0.6' }), { mode: 'sonnet', model: 'claude-sonnet-5-5', floor: 0.6 });
  assert.equal(verifierSettings({ BLUFF_VERIFIER: 'opus' }).model, 'claude-opus-5-5');
  assert.throws(() => verifierSettings({ BLUFF_PROPOSER_FLOOR: '0.55' }), /needs BLUFF_VERIFIER on/);
  assert.throws(() => verifierSettings({ BLUFF_VERIFIER: 'haiku' }), /must be off, sonnet or opus/);
  assert.throws(() => verifierSettings({ BLUFF_VERIFIER: 'sonnet', BLUFF_PROPOSER_FLOOR: 'low' }), /must be a number/);
  assert.equal(VERIFIER_PROMPT, EVAL_PROMPT, 'the live prompt is the one evaluated offline');
});

const answer = (verdict, reason = 'They offer only two choices.') => ({ stop_reason: 'end_turn', parsed_output: { verdict, reason }, usage: {} });

test('one cached prompt, adaptive thinking at effort low; a verdict comes back, and the log holds no text', async () => {
  const sent = [];
  const logs = [];
  const client = { messages: { stream: (p) => { sent.push(p); return { abort() {}, finalMessage: async () => answer('genuine') }; } } };
  const verify = createVerifier({ model: 'claude-sonnet-5-5', client, log: (l) => logs.push(l) });
  assert.deepEqual(await verify(FLAG, 'Around it. Either we build it or the town dies. More.', 'user-a'), { verdict: 'genuine', reason: 'They offer only two choices.' });
  assert.equal(sent[0].model, 'claude-sonnet-5-5');
  assert.deepEqual(sent[0].thinking, { type: 'adaptive' });
  assert.equal(sent[0].output_config.effort, 'low');
  assert.deepEqual(sent[0].system, [{ type: 'text', text: VERIFIER_PROMPT, cache_control: { type: 'ephemeral' } }]);
  assert.match(sent[0].messages[0].content, /^<fallacy>false dilemma<\/fallacy>\n<passage>\nEither we build it/);
  assert.match(logs[0], /^verifier: genuine false dilemma, \d+ ms$/);
  assert.equal(/town|two choices/.test(logs.join('\n')), false);
});

test('a timeout or an error is retried once; then it is unavailable; the hourly ceiling is per account', async () => {
  let calls = 0;
  const hangsOnce = { messages: { stream: () => {
    calls += 1;
    if (calls === 1) {
      let reject;
      return { abort() { reject(new Error('aborted')); }, finalMessage: () => new Promise((_, r) => { reject = r; }) };
    }
    return { abort() {}, finalMessage: async () => answer('borderline') };
  } } };
  const logs = [];
  const verify = createVerifier({ model: 'm', client: hangsOnce, timeoutMs: 20, log: (l) => logs.push(l) });
  assert.equal((await verify(FLAG, 'c', 'u')).verdict, 'borderline');
  assert.equal(calls, 2);
  assert.match(logs.join('\n'), /verifier: timeout, retrying once[\s\S]*\(after a retry\)/);
  const broken = { messages: { stream: () => ({ abort() {}, finalMessage: async () => { throw Object.assign(new Error('x'), { status: 500 }); } }) } };
  const down = createVerifier({ model: 'm', client: broken, log: () => {} });
  assert.deepEqual(await down(FLAG, 'c', 'u'), { unavailable: 'error' });
  const ok = { messages: { stream: () => ({ abort() {}, finalMessage: async () => answer('genuine') }) } };
  const limited = createVerifier({ model: 'm', client: ok, budget: createCallBudget({ max: 2 }), log: () => {} });
  assert.equal((await limited(FLAG, 'c', 'a')).verdict, 'genuine');
  assert.equal((await limited(FLAG, 'c', 'a')).verdict, 'genuine');
  assert.deepEqual(await limited(FLAG, 'c', 'a'), { unavailable: 'ceiling' });
  assert.equal((await limited(FLAG, 'c', 'b')).verdict, 'genuine', 'another account has its own ceiling');
});

test('labels come from the verdict; "not" is dropped; unavailable falls back to the 0.7 rule as "Less sure"', () => {
  assert.deepEqual(decide(FLAG, { verdict: 'genuine', reason: 'r' }), { show: true, label: 'fairly', reason: 'r' });
  assert.deepEqual(decide(FLAG, { verdict: 'borderline', reason: 'r' }), { show: true, label: 'less', reason: 'r' });
  assert.deepEqual(decide(FLAG, { verdict: 'not', reason: 'r' }), { show: false });
  assert.deepEqual(decide(FLAG, { unavailable: 'timeout' }), { show: false, fallback: true }, '0.62 is under the 0.7 rule');
  assert.deepEqual(decide({ ...FLAG, confidence: 0.75 }, { unavailable: 'timeout' }), { show: true, label: 'less', fallback: true });
});

// An analyser whose first stage returns the given flags (validated as analyse would: recorded in seen).
function analyserWith(batches, { check, logs = [] } = {}) {
  const shown = [];
  const retracted = [];
  const runs = [];
  const run = async (_input, { seen, floor }) => {
    runs.push(floor);
    const out = [];
    for (const f of batches.shift() ?? []) {
      const key = f.quote.toLowerCase().replace(/[^a-z ]/g, '').trim();
      if (seen.has(key)) continue;
      seen.set(key, { quote: f.quote, fallacy: f.fallacy });
      out.push(f);
    }
    return out;
  };
  const a = createAnalyser({ onFlags: (flags) => shown.push(...flags), onRetract: (f) => retracted.push(f.id), run, log: (l) => logs.push(l), intervalMs: 0, showText: false, check, floor: 0.55 });
  return { a, shown, retracted, runs };
}
const settle = () => new Promise((r) => setTimeout(r, 20));

test('with a check, each flag is shown only after it, with its label and plain reason; "not" stays deduped', async () => {
  const verdicts = { 'Either we build it or the town dies.': 'genuine', 'He is a liar, so ignore him.': 'not', 'Everyone I know hates it.': 'borderline' };
  const checked = [];
  const check = async (flag, context) => { checked.push([flag.quote, context.length > 0]); return decide(flag, { verdict: verdicts[flag.quote], reason: `Plain ${flag.fallacy}.` }); };
  const logs = [];
  const { a, shown, runs } = analyserWith([
    [{ ...FLAG }, { quote: 'He is a liar, so ignore him.', fallacy: 'ad hominem', explanation: 'x', confidence: 0.58 }, { quote: 'Everyone I know hates it.', fallacy: 'hasty generalisation', explanation: 'x', confidence: 0.9 }],
    [{ quote: 'He is a liar, so ignore him.', fallacy: 'ad hominem', explanation: 'x', confidence: 0.8 }], // proposed again later
  ], { check, logs });
  a.addCommitted('Either we build it or the town dies. He is a liar, so ignore him. Everyone I know hates it.');
  await settle();
  a.addCommitted('He is a liar, so ignore him, again.');
  await settle();
  assert.deepEqual(runs, [0.55, 0.55], 'the first stage runs at the lower floor');
  assert.deepEqual(shown.map((f) => [f.fallacy, f.label, f.explanation]), [['false dilemma', 'fairly', 'Plain false dilemma.'], ['hasty generalisation', 'less', 'Plain hasty generalisation.']]);
  assert.equal(checked.length, 3, 'the "not" quote is never checked a second time');
  assert.match(logs.join('\n'), /flag 2 \(ad hominem\) not shown after its check/);
  assert.equal(/town|liar|hates/.test(logs.join('\n')), false, 'no text in the log');
  a.close();
});

test('a flag withdrawn while it is being checked is never shown, and nothing is retracted from the extension', async () => {
  let release;
  const check = (flag) => new Promise((r) => { release = () => r(decide(flag, { verdict: 'genuine', reason: '' })); });
  const logs = [];
  const { a, shown, retracted } = analyserWith([[{ ...FLAG }]], { check, logs });
  a.setPartial('Either we build it or the town dies.'); // from partial text, so it can be withdrawn
  await settle();
  a.setPartial('Either we build a bridge, or the town will grow.'); // Scribe revised it: the quote has gone
  release();
  await settle();
  assert.deepEqual(shown, []);
  assert.deepEqual(retracted, [], 'never shown, so nothing to retract');
  assert.match(logs.join('\n'), /flag 1 was withdrawn while being checked, not shown/);
  a.close();
});

test('with the verifier unavailable, a flag at 0.7 or above is still shown as "Less sure"; below it is not', async () => {
  const check = async (flag) => decide(flag, { unavailable: 'timeout' });
  const { a, shown } = analyserWith([[{ ...FLAG, confidence: 0.6 }, { quote: 'Everyone I know hates it.', fallacy: 'hasty generalisation', explanation: 'Own words.', confidence: 0.74 }]], { check });
  a.addCommitted('Either we build it or the town dies. Everyone I know hates it.');
  await settle();
  assert.deepEqual(shown.map((f) => [f.fallacy, f.label, f.explanation]), [['hasty generalisation', 'less', 'Own words.']]);
  a.close();
});

// Reasons replace the analyser's explanation on screen, so they are never cut mid-sentence (the live run of
// 20 November 2026 showed notes ending "...time period or source, though").
const verifyWith = (reason) => createVerifier({ model: 'claude-sonnet-5-5', log: () => {},
  client: { messages: { stream: () => ({ abort() {}, finalMessage: async () => answer('genuine', reason) }) } } });

test('the verifier is asked for one complete sentence of 25 words or fewer, and one that fits is kept whole', async () => {
  for (const prompt of [VERIFIER_PROMPT, VERIFIER_KINDS_PROMPT]) assert.match(prompt, /- reason: one complete sentence of 25 words or fewer, ending with a full stop, for the person listening/);
  assert.equal(REASON_WORDS, 25);
  const exactly25 = 'The speaker offers only two outcomes, closing the street now or losing it, and leaves out every other option that the council could try first.';
  assert.equal(exactly25.split(' ').length, 25);
  assert.equal((await verifyWith(exactly25)(FLAG, 'c', 'u')).reason, exactly25);
});

test('a reason that is too long is kept up to its last full sentence that fits', async () => {
  const long = 'The speaker offers only two outcomes. Closing the street now or watching it die are presented as the only choices, with nothing else in between at all, though';
  assert.equal((await verifyWith(long)(FLAG, 'c', 'u')).reason, 'The speaker offers only two outcomes.');
  assert.equal(fitReason('Short one. Second short one! Then a third sentence that runs on and on well past the limit of twenty-five words that the note allows on screen.'), 'Short one. Second short one!');
  assert.equal(fitReason('He says “close it now.” Then he goes on for a very long time about many other things that are not part of this point at all, though'), 'He says “close it now.”');
});

test('with no full sentence that fits, the analyser\'s own explanation is shown', async () => {
  const runOn = 'The speaker gives a 300% rise in parking fines as a sign of something bad but with no starting amount time period or source though it may be';
  const result = await verifyWith(runOn)(FLAG, 'c', 'u');
  assert.deepEqual(result, { verdict: 'genuine', reason: '' });
  const { a, shown } = analyserWith([[{ ...FLAG }]], { check: async (flag) => decide(flag, result) });
  a.addCommitted('Either we build it or the town dies.');
  await settle();
  assert.deepEqual(shown.map((f) => [f.label, f.explanation]), [['fairly', 'Only two options.']]);
  a.close();
});
