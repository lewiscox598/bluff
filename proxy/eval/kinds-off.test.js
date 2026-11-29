// eval/kinds-off.js (overnight task 3) with a fake model, so nothing is called. One test per risk:
// - measuring the wrong kinds, or the wrong pipeline: the off kinds, verifier and floor must be read from
//   deploy.sh itself;
// - a catch counted when the note quotes a lookalike or another kind, or a lookalike counted as a catch;
// - the verifier's "not" ignored, or its cost left out;
// - a run past the cap reporting figures as if complete.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { deployedSettings, itemFor, kindsOff, main, transcripts } from './kinds-off.js';

const SET = {
  clean: [
    'The library opens at nine on weekdays and ten on Saturdays.',
    'The bridge was built in 1874 from local sandstone and has three arches.',
    'Tomatoes grow best in full sun and are watered at the base.',
    'The number twelve bus runs every fifteen minutes in the day.',
    'Bees carry pollen from flower to flower as they collect nectar.',
  ],
  items: [
    { kind: 'false urgency', planted: true, text: 'Sign the petition now, right now, and do not stop to think about it.' },
    { kind: 'bandwagon appeal', planted: true, text: 'Millions of people have already switched, so you should switch too.' },
    { kind: 'false urgency', planted: false, text: 'The consultation closes at midnight on Friday, so please respond before then.' },
    { kind: 'single story as proof', planted: true, text: 'My uncle smoked forty a day and lived to ninety-five, so smoking is fine.' },
  ],
};

// The fake model. The analyser, when its prompt defines a kind, flags that kind's sentences it is shown (and the
// false urgency lookalike, wrongly); the verifier says "not" to anything quoting the lookalike.
function fakeClient(calls) {
  return { messages: { stream: (params) => {
    const system = params.system.map((s) => s.text).join('\n');
    const message = JSON.stringify(params.messages);
    calls.push(system.startsWith('You check one passage') ? 'verify' : 'analyse');
    const usage = { input_tokens: 1000, output_tokens: 20 };
    if (system.startsWith('You check one passage')) {
      const passage = message.split('<passage>')[1]?.split('</passage>')[0] ?? '';
      const verdict = passage.includes('consultation closes') ? 'not' : 'genuine';
      return { on() {}, abort() {}, finalMessage: async () => ({ stop_reason: 'end_turn', usage, parsed_output: { verdict, reason: 'Fits.' } }) };
    }
    const flags = SET.items.filter((i) => message.includes(i.text) && system.includes(`\n${i.kind}\n`) || (message.includes(i.text) && system.includes(`${i.kind}:`)))
      .map((i) => ({ fallacy: i.kind, quote: i.text, explanation: 'x', confidence: 0.8 }));
    return { on() {}, abort() {}, finalMessage: async () => ({ stop_reason: 'end_turn', usage, parsed_output: { flags } }) };
  } } };
}

// The deploy.sh settings of the 20 November measure, when three kinds were still off. The whole-run tests use
// these, so they test the tool rather than whichever kinds happen to be on today.
const MEASURED = 'KINDS="dodging,unsupported,loaded,slogan instead of a reason"\nVERIFIER=sonnet\nPROPOSER_FLOOR=0.6\n';

test('the off kinds, the verifier and the floor are read from deploy.sh itself', () => {
  const live = deployedSettings();
  assert.deepEqual(live.kinds, ['dodging', 'unsupported', 'loaded', 'slogan instead of a reason', 'false urgency', 'bandwagon appeal']);
  assert.equal(live.verifier, 'sonnet');
  assert.equal(live.floor, 0.6);
  assert.deepEqual(kindsOff(live.kinds), ['single story as proof']);
  assert.deepEqual(deployedSettings(MEASURED).kinds, ['dodging', 'unsupported', 'loaded', 'slogan instead of a reason']);
  assert.deepEqual(kindsOff(deployedSettings(MEASURED).kinds), ['false urgency', 'bandwagon appeal', 'single story as proof']);
  assert.deepEqual(kindsOff([...live.kinds, 'tactics']), []);
  assert.deepEqual(deployedSettings('KINDS=""\nVERIFIER=off\nPROPOSER_FLOOR=0.7\n'), { kinds: [], verifier: 'off', verifierModel: null, floor: 0.7 });
});

test('transcripts interleave paragraphs and items, and a quote is matched to its own item only', () => {
  const t = transcripts(SET);
  assert.ok(t.planted.startsWith(SET.clean[0]) && t.planted.endsWith(SET.clean[4]));
  assert.ok(!t.clean.includes('petition'));
  assert.throws(() => transcripts({ clean: ['a'], items: [{ text: 'b' }] }), /one more paragraph than items/);
  assert.equal(itemFor('Sign the petition now, right now', SET.items), SET.items[0]);
  assert.equal(itemFor('The bridge was built in 1874', SET.items), null);
});

test('a whole run: catches, the lookalike dropped by the verifier, other kinds not counted, and cost per hour', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bluff-kinds-'));
  try {
    const set = join(dir, 'set.json');
    writeFileSync(set, JSON.stringify(SET));
    const out = [];
    const calls = [];
    const code = await main(['--set', set, '--cost-cap-gbp', '1'], { client: fakeClient(calls), write: (l) => out.push(l), progress: () => {}, realIntervalMs: 0, deploySource: MEASURED });
    assert.equal(code, 0, out.join('\n'));
    const text = out.join('\n');
    assert.match(text, /^off: false urgency, bandwagon appeal, single story as proof$/m);
    assert.match(text, /^false urgency: caught 1\/1 planted \(100%\)$/m);
    assert.match(text, /^ {2}wrongly: 0\/1 lookalikes, 0 on other kinds' examples, 0 on clean speech \(0\.0 an hour\)$/m, 'the verifier said not to the lookalike');
    assert.match(text, /^bandwagon appeal: caught 1\/1 planted/m);
    assert.match(text, /^single story as proof: caught 1\/1 planted/m);
    assert.match(text, /cost: £\d+\.\d{3} an hour of listening with it on, [+-]£\d+\.\d{3} against the deployed kinds/);
    assert.ok(calls.includes('verify'), 'the second check ran');
    assert.doesNotMatch(text, /petition|uncle|Millions/, 'no passage on stdout');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the cap stops the run and no figures are given', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bluff-kinds-'));
  try {
    const set = join(dir, 'set.json');
    writeFileSync(set, JSON.stringify(SET));
    const out = [];
    const code = await main(['--set', set, '--cost-cap-gbp', '0.0001'], { client: fakeClient([]), write: (l) => out.push(l), progress: () => {}, realIntervalMs: 0, deploySource: MEASURED });
    assert.equal(code, 2);
    assert.match(out.join('\n'), /CAP REACHED/);
    assert.doesNotMatch(out.join('\n'), /caught/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
