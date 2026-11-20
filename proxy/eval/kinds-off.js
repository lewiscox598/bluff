// The kinds still off (overnight task 3, 20 November 2026): every kind of note in docs/BEYOND_FALLACIES.md that
// infra/deploy.sh's KINDS does not switch on, measured offline before anyone switches it on. For each kind:
// how many of its planted examples it catches, how often it fires where it should not (on clean speech, on its
// lookalikes from the "Not this" lines, and on the other kinds' examples), and what it adds to the cost of an
// hour of listening.
//
//   node --env-file=../.env eval/kinds-off.js --set ~/bluff-eval/kinds-off/set.json \
//     [--real ~/bluff-eval/uk-pmqs-2025-01-08.txt] [--cost-cap-gbp 1] [--review-out ~/bluff-eval/kinds-off/review.jsonl]
//   (from proxy/)
//   --plan-only            print what would run and an upper estimate of the cost, and call nothing
//
// It runs the live pipeline, configured as deploy.sh configures it: the analyser with the deployed kinds, plus
// one off kind at a time, through score-transcript.js's replay (the real analyse(), prompt, dedupe and timing).
// Each candidate of the kind at or above the first-stage floor (deploy.sh PROPOSER_FLOOR) is checked by the
// verifier deploy.sh names, as the live second check does (verifier.js decide()). A planted example counts as
// caught when a shown note of its kind quotes it; one shown as hasty generalisation (BEYOND_FALLACIES.md: "Where
// hasty generalisation fits better, use that fallacy instead") is counted on its own line.
//
// The set (outside the repo, invented and attributed to nobody): { clean: [paragraph, ...], items: [{ kind,
// planted, text }, ...] } with one more paragraph than items. Two transcripts are made from it: "planted"
// (paragraph, item, paragraph, ...) and "clean" (the paragraphs alone). --real adds a real transcript, for
// shown notes an hour on real speech (a volume, not a false-positive rate: real speech may hold real cases).
// Stdout holds counts, rates and costs only, no passage; --review-out writes each shown note with its quote.
// The key comes from ANTHROPIC_API_KEY through --env-file; it is never read or printed here.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CONFIDENCE_FLOOR, MIN_INTERVAL_MS, analyserPrompt, kindsSettings, namesFor } from '../analyser.js';
import { KIND_DEFINITIONS } from '../fallacies.js';
import { VERIFIER_MODELS, createVerifier, decide } from '../verifier.js';
import { assertOutsideRepo, costUsd, createBudget, parseArgs } from './money.js';
import { scoreTranscript } from './score-transcript.js';

const DEPLOY = new URL('../../infra/deploy.sh', import.meta.url);
const WORDS_PER_SECOND = 2.5;

// What deploy.sh switches on: its KINDS, VERIFIER and PROPOSER_FLOOR lines, read from the script itself.
export function deployedSettings(source = readFileSync(DEPLOY, 'utf8')) {
  const line = (name) => source.match(new RegExp(`^${name}="?([^"\\n]*)"?$`, 'm'))?.[1];
  const kinds = kindsSettings({ BLUFF_KINDS: line('KINDS') ?? '' }).listening;
  const verifier = line('VERIFIER') ?? 'off';
  const floor = Number(line('PROPOSER_FLOOR') ?? CONFIDENCE_FLOOR);
  return { kinds, verifier, verifierModel: VERIFIER_MODELS[verifier] ?? null, floor };
}

// The kinds no deployed setting covers, by family or by name.
export function kindsOff(deployedKinds) {
  return KIND_DEFINITIONS.filter((k) => !deployedKinds.includes(k.family) && !deployedKinds.includes(k.name)).map((k) => k.name);
}

export function transcripts(set) {
  if (!Array.isArray(set.clean) || !Array.isArray(set.items) || set.clean.length !== set.items.length + 1) {
    throw new Error('the set needs clean paragraphs and items, with one more paragraph than items');
  }
  const planted = [set.clean[0]];
  set.items.forEach((item, i) => planted.push(item.text, set.clean[i + 1]));
  return { planted: planted.join(' '), clean: set.clean.join(' ') };
}

const words = (s) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
export const hours = (text) => words(text).length / WORDS_PER_SECOND / 3600;

// The item a quote comes from: most of the quote's words are in it, in the same order of appearance.
export function itemFor(quote, items) {
  const q = words(quote);
  if (q.length === 0) return null;
  let best = null;
  let bestShare = 0;
  for (const item of items) {
    const t = new Set(words(item.text));
    const share = q.filter((w) => t.has(w)).length / q.length;
    if (share > bestShare) { best = item; bestShare = share; }
  }
  return bestShare >= 0.6 ? best : null;
}

// A client that records every response's usage, so the verifier's cost is counted too.
function recording(client, onUsage) {
  return { messages: { stream: (params) => {
    const stream = client.messages.stream(params);
    const finalMessage = stream.finalMessage.bind(stream);
    stream.finalMessage = async () => { const r = await finalMessage(); onUsage(r.usage, params.model); return r; };
    return stream;
  } } };
}

// One configuration over one transcript: the shown notes and the cost.
async function run(text, { client, budget, families, settings, realIntervalMs, intervalMs }) {
  const candidates = [];
  const tally = await scoreTranscript(text, {
    client, budget, realIntervalMs, intervalMs, prompt: analyserPrompt(families), names: namesFor(families),
    onCandidate: (c) => candidates.push(c),
  });
  let verifyUsd = 0;
  const verify = settings.verifierModel
    ? createVerifier({ model: settings.verifierModel, client: recording(client, (u, m) => { const c = costUsd(u, m); verifyUsd += c; budget.add(c); }), log: () => {}, budget: { take: () => true } })
    : null;
  const shown = [];
  const seen = [];
  for (const c of candidates) {
    if (c.confidence < settings.floor) continue;
    if (seen.some((q) => q === c.quote || q.includes(c.quote) || c.quote.includes(q))) continue; // the analyser's dedupe, roughly
    seen.push(c.quote);
    if (!budget.allows()) break;
    const outcome = verify ? decide(c, await verify(c, c.window)) : { show: c.confidence >= CONFIDENCE_FLOOR };
    if (outcome.show) shown.push({ ...c, label: outcome.label });
  }
  return { shown, analyserUsd: tally.costUsd, verifyUsd, calls: tally.calls };
}

// Per kind: caught, missed, fired wrongly, and the cost against the deployed configuration.
export function score(kind, { planted, clean, real }, base, items, texts) {
  const mine = items.filter((i) => i.kind === kind && i.planted);
  const caught = new Set();
  const asHasty = new Set();
  let onLookalikes = 0;
  let onOthers = 0;
  for (const note of planted.shown) {
    const item = itemFor(note.quote, items);
    if (note.fallacy === kind) {
      if (item?.kind === kind && item.planted) caught.add(item.text);
      else if (item && item.kind === kind) onLookalikes += 1;
      else onOthers += 1;
    } else if (note.fallacy === 'hasty generalisation' && item?.kind === kind && item.planted) asHasty.add(item.text);
  }
  const lookalikes = items.filter((i) => i.kind === kind && !i.planted).length;
  const cleanHours = hours(texts.clean);
  const onClean = clean.shown.filter((n) => n.fallacy === kind).length;
  const perHour = (r, t) => (r.analyserUsd + r.verifyUsd) / hours(t);
  return {
    kind,
    caught: caught.size, planted: mine.length,
    asHastyOnly: [...asHasty].filter((t) => !caught.has(t)).length,
    onLookalikes, lookalikes, onOthers,
    onClean, cleanPerHour: onClean / cleanHours,
    realPerHour: real ? real.shown.filter((n) => n.fallacy === kind).length / hours(texts.real) : null,
    usdPerHour: perHour(clean, texts.clean),
    addedUsdPerHour: perHour(clean, texts.clean) - perHour(base.clean, texts.clean),
  };
}

export function formatLine(s, usdPerGbp) {
  const gbp = (usd) => `£${(usd / usdPerGbp).toFixed(3)}`;
  return [
    `${s.kind}: caught ${s.caught}/${s.planted} planted (${Math.round((100 * s.caught) / s.planted)}%)${s.asHastyOnly ? `, ${s.asHastyOnly} more shown only as hasty generalisation` : ''}`,
    `  wrongly: ${s.onLookalikes}/${s.lookalikes} lookalikes, ${s.onOthers} on other kinds' examples, ${s.onClean} on clean speech (${s.cleanPerHour.toFixed(1)} an hour)${s.realPerHour === null ? '' : `; ${s.realPerHour.toFixed(1)} shown an hour on the real transcript`}`,
    `  cost: ${gbp(s.usdPerHour)} an hour of listening with it on, ${s.addedUsdPerHour >= 0 ? '+' : ''}${gbp(s.addedUsdPerHour)} against the deployed kinds`,
  ].join('\n');
}

const VALUE_FLAGS = ['--set', '--real', '--cost-cap-gbp', '--usd-per-gbp', '--review-out'];

export async function main(argv, { client, write = console.log, progress = console.error, realIntervalMs = MIN_INTERVAL_MS, intervalMs = MIN_INTERVAL_MS, deploySource } = {}) {
  const { options } = parseArgs(argv, VALUE_FLAGS);
  if (!options['--set']) { write('Usage: node --env-file=../.env eval/kinds-off.js --set <set.json> [--real <transcript.txt>] [--cost-cap-gbp 1] [--review-out <path>] [--plan-only]'); return 1; }
  const settings = deployedSettings(deploySource);
  const off = kindsOff(settings.kinds);
  const set = JSON.parse(readFileSync(options['--set'], 'utf8'));
  const texts = { ...transcripts(set), ...(options['--real'] ? { real: readFileSync(options['--real'], 'utf8') } : {}) };
  const unknown = set.items.filter((i) => !off.includes(i.kind));
  if (unknown.length) throw new Error(`the set has items for kinds that are not off: ${[...new Set(unknown.map((i) => i.kind))].join(', ')}`);
  const configs = [{ name: 'deployed', families: settings.kinds }, ...off.map((k) => ({ name: k, families: [...settings.kinds, k] }))];
  const totalHours = hours(texts.planted) + hours(texts.clean) + (texts.real ? hours(texts.real) : 0);
  write(`deployed: kinds ${settings.kinds.join(', ')}; verifier ${settings.verifier} (${settings.verifierModel ?? 'none'}), first-stage floor ${settings.floor}`);
  write(`off: ${off.join(', ')}`);
  write(`set: ${set.items.filter((i) => i.planted).length} planted, ${set.items.filter((i) => !i.planted).length} lookalikes; ${(hours(texts.planted) * 60).toFixed(1)} min planted, ${(hours(texts.clean) * 60).toFixed(1)} min clean${texts.real ? `, ${(hours(texts.real) * 60).toFixed(1)} min real` : ''}`);
  write(`runs: ${configs.length} configurations x ${texts.real ? 3 : 2} transcripts, ${(configs.length * totalHours).toFixed(2)} hours of replayed speech`);
  if (options['--plan-only']) return 0;

  const budget = createBudget(Number(options['--cost-cap-gbp'] ?? 1), Number(options['--usd-per-gbp'] ?? undefined) || undefined);
  const review = options['--review-out'] ? assertOutsideRepo(options['--review-out']) : null;
  if (review) writeFileSync(review, '');
  if (!client) client = new (await import('@anthropic-ai/sdk')).default();
  const results = {};
  for (const config of configs) {
    results[config.name] = {};
    for (const [which, text] of Object.entries(texts)) {
      progress(`kinds-off: ${config.name} on ${which}: started, spent about £${budget.spentGbp.toFixed(4)}`);
      const r = await run(text, { client, budget, families: config.families, settings, realIntervalMs, intervalMs });
      results[config.name][which] = r;
      if (review) for (const n of r.shown) appendFileSync(review, `${JSON.stringify({ config: config.name, transcript: which, fallacy: n.fallacy, confidence: n.confidence, label: n.label, quote: n.quote })}\n`);
      if (budget.stopped) break;
    }
    if (budget.stopped) break;
  }
  if (budget.stopped) { write(`CAP REACHED: spent about £${budget.spentGbp.toFixed(4)}; no per-kind figures, as some runs did not finish`); return 2; }
  const base = results.deployed;
  const baseShownClean = base.clean.shown.length;
  write(`deployed kinds on clean speech: ${baseShownClean} shown (${(baseShownClean / hours(texts.clean)).toFixed(1)} an hour); cost £${((base.clean.analyserUsd + base.clean.verifyUsd) / hours(texts.clean) / budget.usdPerGbp).toFixed(3)} an hour`);
  for (const kind of off) write(formatLine(score(kind, results[kind], base, set.items, texts), budget.usdPerGbp));
  write(`spent about £${budget.spentGbp.toFixed(4)} of the £${(budget.capUsd / budget.usdPerGbp).toFixed(2)} cap`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => { console.log(`kinds-off: ${error.message}`); process.exit(1); });
}
