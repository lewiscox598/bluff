// Live acceptance check for the analyser. Makes two paid calls to Claude Haiku (a fraction of a cent).
// Run from proxy/: node --env-file=../.env check-analyser.live.js
// Pass: the first run returns exactly the two expected flags; the second, with the same dedupe
// state, returns none. The clean paragraph and the two lookalikes must never be flagged.

import Anthropic from '@anthropic-ai/sdk';
import { MODEL, analyse } from './analyser.js';

const PARAGRAPHS = {
  'fallacy: ad hominem':
    'My opponent wants us to fund the new library, but he was arrested for drunk driving ten years ago, so nobody should listen to anything he says about public money.',
  'fallacy: false dilemma':
    'Either we cut the arts budget completely or the town goes bankrupt next year. There is no other option.',
  'clean':
    'The library project is projected to cost four million pounds over three years. The council will vote on it in March, after a public consultation, and residents can comment online until the end of February.',
  'lookalike: expert consensus':
    'The structural engineers who inspected the old library all concluded that the roof is unsafe, and the national building safety board agrees with their report, so I think we should take the roof seriously.',
  'lookalike: evidenced chain of consequences':
    'If we close the bus route, the council\'s own survey says about four hundred residents lose their only way to the clinic. The clinic has already said that a drop in visits of that size would cost it its weekday funding, and without that funding it would have to cut its opening hours.',
};
const EXPECTED = ['ad hominem', 'false dilemma'];
const text = Object.values(PARAGRAPHS).join(' ');

// Haiku 5.5 prices for prompts up to 100K tokens, per million tokens (platform.claude.com pricing).
const PRICE_IN = 0.10;
const PRICE_OUT = 0.50;
let inputTokens = 0;
let outputTokens = 0;
const real = new Anthropic();
const client = { messages: { stream: (params) => {
  const stream = real.messages.stream(params);
  return {
    on: (...args) => stream.on(...args),
    finalMessage: async () => {
      const response = await stream.finalMessage();
      inputTokens += response.usage.input_tokens;
      outputTokens += response.usage.output_tokens;
      console.log(`(model returned ${response.parsed_output?.flags?.length ?? 'no'} raw flags before validation and dedupe)`);
      return response;
    },
  };
} } };

const seen = new Set();
const first = await analyse({ text }, { seen, client });
console.log(`Model ${MODEL}. Run 1 flags:`);
console.log(JSON.stringify(first, null, 2));
const second = await analyse({ text }, { seen, client });
console.log('Run 2 flags (same dedupe state):');
console.log(JSON.stringify(second, null, 2));

const found = first.map((f) => f.fallacy).sort();
const quotesFrom = (key) => first.some((f) => PARAGRAPHS[key].toLowerCase().includes(f.quote.toLowerCase().replace(/[.!?]$/, '')));
const checks = [
  ['run 1 has exactly the two expected fallacies', JSON.stringify(found) === JSON.stringify(EXPECTED)],
  ['the ad hominem flag quotes the ad hominem paragraph', quotesFrom('fallacy: ad hominem')],
  ['the false dilemma flag quotes the false dilemma paragraph', quotesFrom('fallacy: false dilemma')],
  ['nothing from the clean paragraph or the lookalikes', !['clean', 'lookalike: expert consensus', 'lookalike: evidenced chain of consequences'].some(quotesFrom)],
  ['run 2 returns nothing', second.length === 0],
];
for (const [name, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
const cost = (inputTokens * PRICE_IN + outputTokens * PRICE_OUT) / 1e6;
console.log(`Tokens: ${inputTokens} in, ${outputTokens} out. Cost about $${cost.toFixed(5)}.`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
