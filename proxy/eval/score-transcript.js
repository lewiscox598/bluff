// Offline scoring harness (task P3-13b): replays debate transcripts through the real analyser and prints
// how the model's confidence is spread, so Lewis can set CONFIDENCE_FLOOR from data. It never changes the
// floor or the prompt.
//
//   node --env-file=../.env eval/score-transcript.js [options] <transcript.txt> [more.txt ...]     (from proxy/)
//
// Options:
//   --max-cost-gbp <n>      stop the whole run once this much is spent (default 1)
//   --usd-per-gbp <n>       the rate for that cap (default 1.25, see money.js)
//   --summary-only          one combined table for all files, plus one line per file
//   --candidates-out <path> write every raw candidate (fallacy, confidence, quote, about 600 characters of
//                           the window around it) as JSON lines, for judge-sample.js; outside the repo only
//   --show-quotes           also print each candidate's quote (local review only; off by default)
//   --segment-sentences <n> sentences per committed segment (default 2, as Scribe commits at short pauses)
//   --words-per-second <n>  the speaking rate the replay assumes (default 2.5)
//
// How it replays: the transcript is split into sentences with the session's own splitter. Each sentence is
// "spoken" on a replay clock at the speaking rate and fed to the session's own analyser (createAnalyser)
// and ready-text code (createReadyText) exactly as session.js does with Scribe's partials, so the analyser
// builds the same 30-second rolling windows and keeps its own call spacing on that clock. Calls also stay
// at least MIN_INTERVAL_MS apart in real time, one at a time. Each call is the real analyse(), so the same
// model, prompt, dedupe and floor apply; the raw candidates are read from the model's own answer before
// the floor.
//
// Output (stdout) holds no transcript text unless --show-quotes is given: counts by fallacy and confidence
// band, how many would be kept at other floors (each with its own dedupe, as the analyser does), calls,
// tokens and the estimated cost. The key comes from ANTHROPIC_API_KEY through --env-file; it is never read
// or printed here.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIDENCE_FLOOR, FALLACIES, MIN_INTERVAL_MS, MODEL, analyse, contextAround, createAnalyser, validateFlags } from '../analyser.js';
import { createReadyText, splitSentences } from '../stable-partials.js';
import { assertOutsideRepo, costUsd, createBudget, parseArgs, totalUsage } from './money.js';

export const BANDS = [[0, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 0.65], [0.65, 0.7], [0.7, 0.8], [0.8, 0.9], [0.9, 1]];
export const BAND_LABELS = BANDS.map(([a, b]) => `${a.toFixed(2)}-${b.toFixed(2)}`);
export const FLOORS = [0.5, 0.55, 0.6, 0.65, 0.7];

// The band a confidence falls in: lower bound included, upper excluded, except 1, which is in the top band.
// -1 for anything outside 0 to 1.
export function bandOf(confidence) {
  if (!(confidence >= 0 && confidence <= 1)) return -1;
  if (confidence === 1) return BANDS.length - 1;
  return BANDS.findIndex(([a, b]) => confidence >= a && confidence < b);
}

// Counts for one file or many: raw candidates by fallacy and band, and flags kept at each floor.
export function createTally() {
  const raw = Object.fromEntries(FALLACIES.map((f) => [f, BANDS.map(() => 0)]));
  const kept = Object.fromEntries(FALLACIES.map((f) => [f, Object.fromEntries(FLOORS.map((x) => [x, 0]))]));
  return {
    raw, kept, outOfRange: 0, calls: 0, usage: [], costUsd: 0,
    addRaw(fallacy, confidence) {
      const band = bandOf(confidence);
      if (band === -1 || !raw[fallacy]) { this.outOfRange += 1; return; }
      raw[fallacy][band] += 1;
    },
    addKept(floor, fallacy) { kept[fallacy][floor] += 1; },
    merge(other) {
      for (const f of FALLACIES) {
        other.raw[f].forEach((n, i) => { raw[f][i] += n; });
        for (const x of FLOORS) kept[f][x] += other.kept[f][x];
      }
      this.outOfRange += other.outOfRange;
      this.calls += other.calls;
      this.usage.push(...other.usage);
      this.costUsd += other.costUsd;
      return this;
    },
  };
}

const quiet = () => {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = (s) => s.split(/\s+/).filter(Boolean).length;

// Replays one transcript. client: the Anthropic client (a fake in tests). budget: shared by the run.
// onCandidate(candidate) is told of each raw candidate, with its quote and window, for --candidates-out
// and --show-quotes only.
export async function scoreTranscript(text, {
  client, budget, segmentSentences = 2, wordsPerSecond = 2.5, intervalMs = MIN_INTERVAL_MS, onCandidate = quiet,
}) {
  const tally = createTally();
  const seenAt = new Map(FLOORS.map((x) => [x, new Map()])); // each floor dedupes on its own
  let clock = 0;
  let lastStart = -Infinity;

  // One analyser call: spaced in real time, capped by the budget, and recorded before the floor.
  const run = async (input, options) => {
    if (!budget.allows()) return [];
    const wait = lastStart + intervalMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastStart = Date.now();
    let response = null;
    const recording = { messages: { stream: (params) => {
      const stream = client.messages.stream(params);
      const finalMessage = stream.finalMessage.bind(stream);
      stream.finalMessage = async () => { response = await finalMessage(); return response; };
      return stream;
    } } };
    const kept = await analyse(input, { ...options, client: recording, log: quiet, retryAfterMs: 0 });
    tally.calls += 1;
    if (response) {
      tally.usage.push(response.usage);
      const cost = costUsd(response.usage, MODEL);
      tally.costUsd += cost;
      budget.add(cost);
    }
    const candidates = response?.stop_reason === 'end_turn' && Array.isArray(response.parsed_output?.flags) ? response.parsed_output.flags : [];
    for (const c of candidates) {
      const name = FALLACIES.find((f) => f.toLowerCase() === String(c?.fallacy).toLowerCase());
      if (!name || typeof c.confidence !== 'number') { tally.outOfRange += 1; continue; }
      tally.addRaw(name, c.confidence);
      onCandidate({ fallacy: name, confidence: c.confidence, quote: String(c.quote), window: contextAround(input.text, String(c.quote)) });
    }
    for (const floor of FLOORS) {
      for (const flag of validateFlags(candidates, input.text, seenAt.get(floor), quiet, { floor })) tally.addKept(floor, flag.fallacy);
    }
    return kept;
  };

  const analyser = createAnalyser({ onFlags: quiet, run, log: quiet, intervalMs, showText: false, now: () => clock });
  const readiness = createReadyText();
  const settle = async () => { while (analyser.busy && !budget.stopped) await sleep(10); };
  const sentences = splitSentences(text.replace(/\s+/g, ' ')).map((s) => s.text);
  for (let i = 0; i < sentences.length && !budget.stopped; i += segmentSentences) {
    const segment = sentences.slice(i, i + segmentSentences);
    for (let j = 0; j < segment.length && !budget.stopped; j += 1) {
      clock += (words(segment[j]) / wordsPerSecond) * 1000;
      const partial = segment.slice(0, j + 1).join(' ');
      analyser.setPartial(readiness.update(partial, clock), partial);
      await settle();
    }
    clock += 800; // the pause that commits a segment
    analyser.addCommitted(segment.join(' '));
    readiness.reset();
    await settle();
  }
  analyser.close();
  return tally;
}

const pad = (v, n) => String(v).padStart(n);

// The table for one file or the whole run. No transcript text.
export function formatTable(tally, title) {
  const lines = [`== ${title} ==`];
  const head = `${'fallacy'.padEnd(22)}${BAND_LABELS.map((l) => pad(l, 11)).join('')}${pad('raw', 6)}  ${FLOORS.map((x) => pad(`kept@${x}`, 10)).join('')}`;
  lines.push(head);
  const sum = BANDS.map(() => 0);
  const keptSum = Object.fromEntries(FLOORS.map((x) => [x, 0]));
  for (const f of FALLACIES) {
    const row = tally.raw[f];
    row.forEach((n, i) => { sum[i] += n; });
    for (const x of FLOORS) keptSum[x] += tally.kept[f][x];
    lines.push(`${f.padEnd(22)}${row.map((n) => pad(n, 11)).join('')}${pad(row.reduce((a, b) => a + b, 0), 6)}  ${FLOORS.map((x) => pad(tally.kept[f][x], 10)).join('')}`);
  }
  lines.push(`${'all'.padEnd(22)}${sum.map((n) => pad(n, 11)).join('')}${pad(sum.reduce((a, b) => a + b, 0), 6)}  ${FLOORS.map((x) => pad(keptSum[x], 10)).join('')}`);
  lines.push(costLine(tally));
  if (tally.outOfRange) lines.push(`candidates with a confidence outside 0-1 or an unknown fallacy: ${tally.outOfRange}`);
  return lines.join('\n');
}

export function costLine(tally) {
  const u = totalUsage(tally.usage);
  return `calls ${tally.calls}, tokens ${u.input_tokens} in, ${u.cache_read_input_tokens} cache read, ${u.cache_creation_input_tokens} cache write, ${u.output_tokens} out, about $${tally.costUsd.toFixed(4)}`;
}

// One line per file in --summary-only mode. No transcript text: the file's name only.
export function fileLine(name, tally) {
  const raw = FALLACIES.reduce((n, f) => n + tally.raw[f].reduce((a, b) => a + b, 0), 0);
  const kept = FALLACIES.reduce((n, f) => n + tally.kept[f][CONFIDENCE_FLOOR], 0);
  return `${path.basename(name)}: ${raw} raw candidates, ${kept} kept at the current floor ${CONFIDENCE_FLOOR}; ${costLine(tally)}`;
}

const VALUE_FLAGS = ['--max-cost-gbp', '--usd-per-gbp', '--candidates-out', '--segment-sentences', '--words-per-second'];

export async function main(argv, { client, write = (line) => console.log(line), intervalMs = MIN_INTERVAL_MS } = {}) {
  const { options, files } = parseArgs(argv, VALUE_FLAGS);
  if (!files.length) {
    write('Usage: node --env-file=../.env eval/score-transcript.js [--max-cost-gbp 1] [--summary-only] [--candidates-out <path>] [--show-quotes] <transcript.txt> ...');
    return 1;
  }
  const budget = createBudget(Number(options['--max-cost-gbp'] ?? 1), Number(options['--usd-per-gbp'] ?? undefined) || undefined);
  const out = options['--candidates-out'] ? assertOutsideRepo(options['--candidates-out']) : null;
  if (out) writeFileSync(out, '');
  if (!client) client = new (await import('@anthropic-ai/sdk')).default();
  const total = createTally();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const tally = await scoreTranscript(text, {
      client, budget, intervalMs,
      segmentSentences: Number(options['--segment-sentences'] ?? 2), wordsPerSecond: Number(options['--words-per-second'] ?? 2.5),
      onCandidate: (c) => {
        if (out) appendFileSync(out, `${JSON.stringify({ file: path.basename(file), ...c })}\n`);
        if (options['--show-quotes']) write(`  ${c.fallacy} ${c.confidence}: "${c.quote}"`);
      },
    });
    total.merge(tally);
    write(options['--summary-only'] ? fileLine(file, tally) : formatTable(tally, path.basename(file)));
    if (budget.stopped) break;
  }
  if (options['--summary-only'] || files.length > 1) write(formatTable(total, `all ${files.length} files`));
  write(`spent about £${budget.spentGbp.toFixed(4)} of the £${(budget.capUsd / budget.usdPerGbp).toFixed(2)} cap${budget.stopped ? ': CAP REACHED, the run stopped early' : ''}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => { console.log(`score-transcript: ${error.message}`); process.exit(1); });
}
