// The wording rule in code (task L-03; proxy/wording.js, extension/share.js): no shown model text may call
// anyone a liar, dishonest, corrupt or the like, or give a verdict, while the fallacies' own names stay
// usable. One test per place model text is shown: the analyser's reasons, explanations, and cards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { validateFlags } from './analyser.js';
import { explain } from './review.js';
import { rulesOnSomeone } from './wording.js';
import { TRANSCRIPT_NOTE, cardParts, cardText } from '../extension/share.js';

const RULINGS = [
  'The speaker is a liar.', 'He is lying about the budget.', 'She lied to the committee.', 'A dishonest answer.', 'He is misleading the public.',
  'They misled voters.', 'A corrupt councillor.', 'The plan is a fraud.', 'They are cheating the taxpayer.', 'A con artist at work.',
  'This is manipulative.', 'An untrustworthy source.', 'Acting in bad faith.', 'A scam from start to finish.', 'Shameless spin.',
  'A disgraceful thing to say.', 'Deceiving the audience.', 'The claim is false.', 'That is wrong.', 'Pure propaganda.', 'He is a hypocrite.',
];
const FINE = [
  'This may be a false dilemma: only two choices are offered.', 'It may set up a false choice between the bridge and decline.',
  'A false dichotomy may be at work here.', 'This step may be weak, because one case does not show a pattern.',
  'The speaker’s reasoning may jump from one vote to every library.', 'The claim would need to be falsifiable to be tested.',
];

test('character words and verdicts are caught; the fallacies\' own names are not', () => {
  for (const text of RULINGS) assert.equal(rulesOnSomeone(text), true, text);
  for (const text of FINE) assert.equal(rulesOnSomeone(text), false, text);
});

test('the analyser never shows a flag whose reason rules on someone', () => {
  const text = 'Either we build the bridge or the town dies. My opponent cannot be trusted on anything.';
  const lines = [];
  const kept = validateFlags([
    { quote: 'Either we build the bridge or the town dies.', fallacy: 'false dilemma', explanation: 'This may be a false dilemma: there may be other choices.', confidence: 0.9 },
    { quote: 'My opponent cannot be trusted on anything.', fallacy: 'ad hominem', explanation: 'The speaker is lying to discredit a dishonest opponent.', confidence: 0.9 },
  ], text, new Map(), (l) => lines.push(l));
  assert.deepEqual(kept.map((f) => f.fallacy), ['false dilemma']);
  assert.ok(lines.includes('analyser: dropped a flag whose reason rules on someone'));
  assert.ok(lines.every((l) => !/lying|dishonest/.test(l)), 'the log holds no reason text');
});

test('an explanation that rules on someone is left out, so the one-line reason shows instead', async () => {
  const flags = [1, 2].map((id) => ({ id, fallacy: 'false dilemma', quote: 'Either we build the bridge or the town dies.', confidence: 0.9 }));
  const client = { messages: { stream: () => ({ finalMessage: async () => ({ stop_reason: 'end_turn', usage: {}, parsed_output: { overall: '', items: [
    { id: 1, text: 'This may be a false dilemma: other choices may exist.' },
    { id: 2, text: 'The speaker is misleading the public with a corrupt choice.' },
  ] } }) }) } };
  const lines = [];
  const out = await explain({ flags, overall: false }, { client, log: (l) => lines.push(l) });
  assert.deepEqual(out.items.map((i) => i.id), [1]);
  assert.ok(lines.some((l) => /1 explanations left out by the wording check/.test(l)));
});

test('a card never carries a ruling, and says its words are an automatic transcript', () => {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../extension/labels.js', import.meta.url), 'utf8'), context);
  const tab = { title: 'A debate', url: 'https://www.youtube.com/watch?v=abc' };
  const flag = { id: 1, quote: 'Either we build the bridge or the town dies.', fallacy: 'false dilemma', explanation: 'This may be a false dilemma.', confidence: 0.9, video: { replayable: true, start: 64 } };
  for (const ruling of RULINGS) {
    const text = cardText(cardParts({ ...flag, explanation: ruling }, { status: 'done', text: ruling, fair: ruling, question: `${ruling.slice(0, -1)}?` }, tab, context.BluffLabels));
    assert.equal(rulesOnSomeone(text.replace(/“[^”]*”/g, '').replace(/not a ruling on who is right/g, '')), false, ruling);
  }
  const text = cardText(cardParts(flag, undefined, tab, context.BluffLabels));
  assert.ok(text.startsWith(`“Either we build the bridge or the town dies.”\n${TRANSCRIPT_NOTE}\n`), 'under the quote');
  assert.equal(TRANSCRIPT_NOTE, 'Automatic transcript, may contain errors.');
  assert.match(text, /https:\/\/www\.youtube\.com\/watch\?v=abc&t=64s/, 'the link to the moment');
  assert.match(text, /This may be a false dilemma\./, 'a fallacy name is not a ruling');
});
