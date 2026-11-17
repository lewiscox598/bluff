// The fair version and a question to ask (task P4-18), measured before BLUFF_FAIR is switched on: the same
// ten invented flags are explained one at a time, as an opened flag is, once with BLUFF_FAIR off and once on.
// It prints the extra tokens and cost per opened flag, and each fair version and question with the wording
// check's result, for Lewis to approve the wording.
//
//   node --env-file=../.env eval/fair-sample.js [--cost-cap-gbp 0.05]      (from proxy/)
//
// The flags are invented and attributed to nobody, so printing them is safe; nothing is written to disk.
// The key comes from ANTHROPIC_API_KEY through --env-file. A failed call prints the API's error message.
import Anthropic from '@anthropic-ai/sdk';
import { REVIEW_MODEL, explain } from '../review.js';
import { costUsd, createBudget, parseArgs, totalUsage } from './money.js';

export const SAMPLE = [
  ['slippery slope', 'If we don’t pass this bill tonight, by next year there won’t be a single library left in this country.'],
  ['ad hominem', 'My opponent has never run a business, so his economic plan simply can’t work.'],
  ['hasty generalisation', 'Everyone I’ve spoken to hates the new scheme, so it’s clearly a failure.'],
  ['false dilemma', 'We patch the old bridge, or we watch this town fall apart. Those are the only two choices.'],
  ['straw man', 'So they want every car off the road by next summer.'],
  ['appeal to authority', 'A famous chef told me the bypass is a bad idea, so that settles it.'],
  ['post hoc', 'The new park opened in May, and burglaries fell in June. The park did that.'],
  ['tu quoque', 'You drive to work every day, so you can’t lecture anyone about traffic.'],
  ['red herring', 'Never mind the budget gap. Have you seen the new logo for the town hall?'],
  ['appeal to emotion', 'Think of the children who will grow up without a park. Vote yes.'],
].map(([fallacy, quote], i) => ({ id: i + 1, fallacy, quote, reason: 'Invented for the sample.', confidence: 0.8, at: `${i + 1}:00`, context: quote }));

async function main() {
  const { options } = parseArgs(process.argv.slice(2), ['--cost-cap-gbp']);
  const capGbp = Number(options['--cost-cap-gbp'] ?? 0.05);
  if (!(capGbp > 0)) throw new Error('--cost-cap-gbp needs a positive number');
  const budget = createBudget(capGbp);
  const anthropic = new Anthropic();
  const usage = { off: [], on: [] };
  let kept = 0;
  let leftOut = 0;
  for (const flag of SAMPLE) {
    const results = {};
    for (const fair of [false, true]) {
      if (!budget.allows()) { console.log(`Stopped at the cost cap (£${capGbp}).`); return report(usage, budget, kept, leftOut); }
      // Record each response's usage, for the cost and the token counts.
      const client = { messages: { stream: (params) => {
        const stream = anthropic.messages.stream(params);
        return { finalMessage: async () => { const m = await stream.finalMessage(); usage[fair ? 'on' : 'off'].push(m.usage); budget.add(costUsd(m.usage, REVIEW_MODEL)); return m; } };
      } } };
      try {
        results[fair] = await explain({ flags: [flag], overall: false, fair }, { client, log: () => {} });
      } catch (error) {
        console.error(`Flag ${flag.id}: ${error.error?.error?.message ?? error.message}`);
      }
    }
    const item = results.true?.items?.[0] ?? {};
    kept += (item.fair ? 1 : 0) + (item.question ? 1 : 0);
    leftOut += (item.fair ? 0 : 1) + (item.question ? 0 : 1);
    console.log(`\n${flag.id}. Possible ${flag.fallacy}: “${flag.quote}”`);
    console.log(`   At its strongest: ${item.fair ?? '(left out by the wording check, or not returned)'}`);
    console.log(`   A question to ask: ${item.question ?? '(left out by the wording check, or not returned)'}`);
  }
  report(usage, budget, kept, leftOut);
}

function report(usage, budget, kept, leftOut) {
  const off = totalUsage(usage.off);
  const on = totalUsage(usage.on);
  const n = Math.max(1, Math.min(usage.off.length, usage.on.length));
  const extraOut = (on.output_tokens - off.output_tokens) / n;
  const extraIn = (on.input_tokens - off.input_tokens) / n;
  const extraUsd = (costUsd(on, REVIEW_MODEL) - costUsd(off, REVIEW_MODEL)) / n;
  console.log(`\n${n} flags, ${REVIEW_MODEL}. Per opened flag, BLUFF_FAIR on adds ${extraOut.toFixed(0)} output and ${extraIn.toFixed(0)} input tokens: $${extraUsd.toFixed(6)} (off $${(costUsd(off, REVIEW_MODEL) / n).toFixed(6)}, on $${(costUsd(on, REVIEW_MODEL) / n).toFixed(6)}).`);
  console.log(`Wording check: ${kept} parts kept, ${leftOut} left out. Spent £${budget.spentGbp.toFixed(4)} of £${(budget.capUsd / budget.usdPerGbp).toFixed(2)}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((error) => { console.error(error.message); process.exit(1); });
