// Other kinds of note (task P4-22; docs/BEYOND_FALLACIES.md). One test per risk: the definitions not parsing;
// a mistyped setting; anything changing while no kind is on; a kind that is off reaching the user; the new kinds
// not understood by the explanation step or the second check; and the new wording rules.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_TOKENS, PRACTISE_PROMPT, SYSTEM_PROMPT, analyse, analyserPrompt, kindsSettings, namesFor, validateFlags } from './analyser.js';
import { FALLACIES, FAMILIES, KINDS, familyOf, kindsIn, parseFallacies } from './fallacies.js';
import { explain } from './review.js';
import { VERIFIER_KINDS_PROMPT, VERIFIER_PROMPT, createVerifier } from './verifier.js';
import { rulesOnSomeone } from './wording.js';

test('the eight kinds parse, each in a family', () => {
  assert.deepEqual(KINDS, ['question dodging', 'false urgency', 'bandwagon appeal', 'slogan instead of a reason', 'single story as proof', 'claim with no reason given', 'number without context', 'loaded word']);
  assert.deepEqual(KINDS.map(familyOf), ['dodging', 'tactics', 'tactics', 'tactics', 'tactics', 'unsupported', 'unsupported', 'loaded']);
  assert.equal(familyOf('straw man'), 'fallacy');
  assert.equal(familyOf('made up'), null);
  assert.deepEqual(FAMILIES, ['dodging', 'tactics', 'unsupported', 'loaded']);
  assert.throws(() => parseFallacies('## x\n\n**Definition:** d\n\n**Conditions:**\n', 'docs/BEYOND_FALLACIES.md'), /docs\/BEYOND_FALLACIES\.md: the section "x" is missing/);
});

test('the settings: none by default, families, and a typo stops the start', () => {
  assert.deepEqual(kindsSettings({}), { listening: [], practise: [] });
  assert.deepEqual(kindsSettings({ BLUFF_KINDS: 'dodging, tactics,dodging', BLUFF_PRACTISE_KINDS: 'loaded' }), { listening: ['dodging', 'tactics'], practise: ['loaded'] });
});

test('one kind can be switched on alone by its exact name, without the rest of its family', () => {
  const { listening } = kindsSettings({ BLUFF_KINDS: 'slogan instead of a reason' });
  assert.deepEqual(kindsIn(listening).map((k) => k.name), ['slogan instead of a reason']);
  assert.deepEqual(namesFor(listening), [...FALLACIES, 'slogan instead of a reason']);
  const prompt = analyserPrompt(listening);
  assert.match(prompt, /^slogan instead of a reason: /m);
  assert.equal(/false urgency|bandwagon appeal|single story as proof/.test(prompt), false, 'the other tactics stay off');
});

test('an unknown name, family or kind, stops the start and says what is allowed', () => {
  for (const bad of ['dodge', 'slogan', 'Slogan instead of a reason']) {
    assert.throws(() => kindsSettings({ BLUFF_KINDS: `dodging,${bad}` }), new RegExp(`BLUFF_KINDS may list only the families dodging, tactics, unsupported, loaded or a kind's exact name \\(.*slogan instead of a reason.*\\), not "${bad}"`));
  }
  assert.throws(() => kindsSettings({ BLUFF_PRACTISE_KINDS: 'loaded words' }), /BLUFF_PRACTISE_KINDS may list only/);
});

test('with no kind on, the prompt, schema and names are exactly as before', async () => {
  assert.equal(analyserPrompt([]), SYSTEM_PROMPT);
  assert.equal(analyserPrompt([], { practise: true }), PRACTISE_PROMPT);
  assert.deepEqual(namesFor([]), FALLACIES);
  const sent = [];
  const client = { messages: { stream: (params) => { sent.push(params); return { on() {}, finalMessage: async () => ({ stop_reason: 'end_turn', parsed_output: { flags: [] }, usage: {}, content: [] }) }; } } };
  await analyse({ text: 'Words.' }, { client, log: () => {} });
  await analyse({ text: 'Words.' }, { client, log: () => {}, prompt: analyserPrompt(['dodging']), names: namesFor(['dodging']) });
  const enumOf = (p) => JSON.stringify(p.output_config.format).match(/"enum":(\[[^\]]*\])/)[1];
  assert.deepEqual(JSON.parse(enumOf(sent[0])), FALLACIES, 'off: the twelve only');
  assert.deepEqual(JSON.parse(enumOf(sent[1])), [...FALLACIES, 'question dodging'], 'on: the twelve and the kind');
  assert.equal(sent[0].max_tokens, MAX_TOKENS);
});

test('a kind on is defined in the prompt with its wording rule; a kind off never gets through', () => {
  const prompt = analyserPrompt(['dodging', 'loaded']);
  assert.ok(prompt.startsWith(SYSTEM_PROMPT));
  assert.match(prompt, /question dodging: An answer that turns away from a clear question/);
  assert.match(prompt, /loaded word: A word or short phrase/);
  assert.doesNotMatch(prompt, /false urgency|number without context/);
  assert.match(prompt, /never use a word such as evasive, misleading, manipulative, unproven or made up/);
  assert.match(analyserPrompt(['loaded'], { practise: true }), /practising their own answer aloud[\s\S]*loaded word:/);

  const text = 'Will you delay the scheme? Well, what I would say is that our town deserves better than this grab.';
  const candidates = [
    { quote: 'Will you delay the scheme? Well, what I would say is that our town deserves better than this grab.', fallacy: 'question dodging', explanation: 'The answer may not address the question asked.', confidence: 0.85 },
    { quote: 'this grab', fallacy: 'loaded word', explanation: '"Grab" may carry a judgement; "plan" would be neutral.', confidence: 0.8 },
  ];
  const on = validateFlags(candidates, text, new Map(), () => {}, { names: namesFor(['dodging']) });
  assert.deepEqual(on.map((f) => [f.fallacy, f.family]), [['question dodging', 'dodging']], 'loaded is off here, so it is dropped');
  const lines = [];
  assert.deepEqual(validateFlags(candidates, text, new Map(), (l) => lines.push(l)), [], 'no kind on: none get through');
  assert.ok(lines.every((l) => !/grab|delay/.test(l)));
  const fallacy = validateFlags([{ quote: 'Will you delay the scheme?', fallacy: 'straw man', explanation: 'It may.', confidence: 0.9 }], text, new Map());
  assert.deepEqual(Object.keys(fallacy[0]), ['quote', 'fallacy', 'explanation', 'confidence'], 'the twelve keep their shape');
});

test('explanations and the second check understand the kinds; the fallacies\' checks are unchanged', async () => {
  let system;
  const client = { messages: { stream: (params) => { system = params.system[0].text; return { finalMessage: async () => ({ stop_reason: 'end_turn', usage: {}, parsed_output: { overall: '', items: [{ id: 1, text: 'The answer may turn to another subject.' }] } }) }; } } };
  const out = await explain({ flags: [{ id: 1, fallacy: 'question dodging', quote: 'Will you delay it? Well, our town deserves better.', confidence: 0.8 }], overall: false }, { client, log: () => {} });
  assert.equal(out.items.length, 1, 'a kind is a valid flag for explaining');
  assert.match(system, /question dodging: An answer that turns away/);

  assert.ok(VERIFIER_KINDS_PROMPT.includes('a possible weak step of the named kind'));
  assert.ok(VERIFIER_KINDS_PROMPT.includes('question dodging: '));
  assert.ok(!VERIFIER_KINDS_PROMPT.includes('ad hominem: '));
  const prompts = [];
  const vclient = { messages: { stream: (params) => { prompts.push(params.system[0].text); return { abort() {}, finalMessage: async () => ({ stop_reason: 'end_turn', usage: {}, parsed_output: { verdict: 'genuine', reason: 'It may.' } }) }; } } };
  const verify = createVerifier({ model: 'claude-sonnet-5-5', client: vclient, log: () => {} });
  await verify({ quote: 'q', fallacy: 'straw man', explanation: 'e', confidence: 0.8 }, 'context', 'u1');
  await verify({ quote: 'q', fallacy: 'loaded word', explanation: 'e', confidence: 0.8 }, 'context', 'u1');
  assert.deepEqual(prompts, [VERIFIER_PROMPT, VERIFIER_KINDS_PROMPT]);
});

test('the wording check also keeps out evaded, unproven, made up and their like', () => {
  for (const text of ['He evaded the question.', 'An evasive answer.', 'She refused to answer.', 'The claim is unproven.', 'That number is made up.', 'A baseless claim.', 'A dubious figure.', 'Bogus statistics.']) {
    assert.equal(rulesOnSomeone(text), true, text);
  }
  for (const text of ['The answer may not address the question asked.', 'No reason was given for this in what was said.', 'This number may need context: compared with what?', '"Grab" may carry a judgement; "take" would be neutral.']) {
    assert.equal(rulesOnSomeone(text), false, text);
  }
  assert.deepEqual(kindsIn(['loaded']).map((k) => k.name), ['loaded word']);
});
