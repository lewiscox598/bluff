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
//   --max-minutes <n>       stop the whole run after this many minutes of wall time (default 240)
//   --practise              use practise mode's prompt (task P4-21, analyser.js PRACTISE_PROMPT), for its cost
//   --kinds <families>      also look for the other kinds of note in these families (task P4-22), comma-separated:
//                           dodging, tactics, unsupported, loaded
// Progress goes to stderr every 20 calls: calls made and the spend so far (counts only).
//
// How it replays: the transcript is split into sentences with the session's own splitter. Each sentence is
// "spoken" on a replay clock at the speaking rate and fed to the session's own analyser (createAnalyser)
// and ready-text code (createReadyText) exactly as session.js does with Scribe's partials, so the analyser
// builds the same 30-second rolling windows and keeps its own call spacing on that clock, with timers that
// run on that clock too (a real timer measured against the replay clock would wait for ever). Calls also stay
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
import { ALL_NAMES, CONFIDENCE_FLOOR, FALLACIES, MIN_INTERVAL_MS, MODEL, analyse, analyserPrompt, contextAround, createAnalyser, kindsSettings, namesFor, validateFlags } from '../analyser.js';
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
  const raw = Object.fromEntries(ALL_NAMES.map((f) => [f, BANDS.map(() => 0)]));
  const kept = Object.fromEntries(ALL_NAMES.map((f) => [f, Object.fromEntries(FLOORS.map((x) => [x, 0]))]));
  return {
    raw, kept, outOfRange: 0, calls: 0, usage: [], costUsd: 0,
    addRaw(fallacy, confidence) {
      const band = bandOf(confidence);
      if (band === -1 || !raw[fallacy]) { this.outOfRange += 1; return; }
      raw[fallacy][band] += 1;
    },
    addKept(floor, fallacy) { kept[fallacy][floor] += 1; },
    merge(other) {
      for (const f of ALL_NAMES) {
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
// intervalMs: the analyser's spacing on the replay clock, as live. realIntervalMs: the spacing in real time
// between model calls (the 2 s cap). deadline: a wall-clock time (ms) after which the run stops.
// onCall(calls, costUsd) is told after each call, for the progress line.
export async function scoreTranscript(text, {
  client, budget, segmentSentences = 2, wordsPerSecond = 2.5, intervalMs = MIN_INTERVAL_MS, realIntervalMs = MIN_INTERVAL_MS,
  onCandidate = quiet, onCall = quiet, deadline = Infinity, prompt, names = FALLACIES,
}) {
  const tally = createTally();
  const seenAt = new Map(FLOORS.map((x) => [x, new Map()])); // each floor dedupes on its own
  let clock = 0;
  let lastStart = -Infinity;
  let inCall = false;
  const timeUp = () => Date.now() > deadline;
  // Timers on the replay clock: the analyser's wait for its next call slot. settle() moves the clock on to
  // the earliest one and runs it, so a wait costs no real time.
  const waiting = [];
  const timers = {
    set: (fn, ms) => { const t = { due: clock + Math.max(0, ms), fn }; waiting.push(t); return t; },
    clear: (t) => { const i = waiting.indexOf(t); if (i !== -1) waiting.splice(i, 1); },
  };

  // One analyser call: spaced in real time, capped by the budget, and recorded before the floor.
  const run = async (input, options) => {
    if (!budget.allows() || timeUp()) return [];
    inCall = true;
    const wait = lastStart + realIntervalMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastStart = Date.now();
    let response = null;
    const recording = { messages: { stream: (params) => {
      const stream = client.messages.stream(params);
      const finalMessage = stream.finalMessage.bind(stream);
      stream.finalMessage = async () => { response = await finalMessage(); return response; };
      return stream;
    } } };
    const kept = await analyse(input, { ...options, client: recording, log: quiet, retryAfterMs: 0, ...(prompt ? { prompt } : {}), names });
    tally.calls += 1;
    if (response) {
      tally.usage.push(response.usage);
      const cost = costUsd(response.usage, MODEL);
      tally.costUsd += cost;
      budget.add(cost);
    }
    const candidates = response?.stop_reason === 'end_turn' && Array.isArray(response.parsed_output?.flags) ? response.parsed_output.flags : [];
    for (const c of candidates) {
      const name = names.find((f) => f.toLowerCase() === String(c?.fallacy).toLowerCase());
      if (!name || typeof c.confidence !== 'number') { tally.outOfRange += 1; continue; }
      tally.addRaw(name, c.confidence);
      onCandidate({ fallacy: name, confidence: c.confidence, quote: String(c.quote), window: contextAround(input.text, String(c.quote)) });
    }
    for (const floor of FLOORS) {
      for (const flag of validateFlags(candidates, input.text, seenAt.get(floor), quiet, { floor, names })) tally.addKept(floor, flag.fallacy);
    }
    inCall = false;
    onCall(tally.calls, tally.costUsd);
    return kept;
  };

  const analyser = createAnalyser({ onFlags: quiet, run, log: quiet, intervalMs, showText: false, now: () => clock, timers });
  const readiness = createReadyText();
  // Until the analyser has nothing left to do: wait out a call in progress, or move the replay clock on to
  // its next call slot and run that at once.
  const settle = async () => {
    while (analyser.busy && !budget.stopped && !timeUp()) {
      if (!inCall && waiting.length) {
        waiting.sort((a, b) => a.due - b.due);
        const next = waiting.shift();
        clock = Math.max(clock, next.due);
        next.fn();
      }
      await sleep(inCall ? 5 : 0);
    }
  };
  const sentences = splitSentences(text.replace(/\s+/g, ' ')).map((s) => s.text);
  for (let i = 0; i < sentences.length && !budget.stopped && !timeUp(); i += segmentSentences) {
    const segment = sentences.slice(i, i + segmentSentences);
    for (let j = 0; j < segment.length && !budget.stopped && !timeUp(); j += 1) {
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
  tally.timedOut = timeUp();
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
  for (const f of ALL_NAMES) {
    const row = tally.raw[f];
    if (!FALLACIES.includes(f) && row.every((n) => n === 0)) continue; // a kind with nothing: not shown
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
  const raw = ALL_NAMES.reduce((n, f) => n + tally.raw[f].reduce((a, b) => a + b, 0), 0);
  const kept = ALL_NAMES.reduce((n, f) => n + tally.kept[f][CONFIDENCE_FLOOR], 0);
  return `${path.basename(name)}: ${raw} raw candidates, ${kept} kept at the current floor ${CONFIDENCE_FLOOR}; ${costLine(tally)}`;
}

const VALUE_FLAGS = ['--kinds', '--max-cost-gbp', '--usd-per-gbp', '--candidates-out', '--segment-sentences', '--words-per-second', '--max-minutes'];

export async function main(argv, {
  client, write = (line) => console.log(line), progress = (line) => console.error(line), realIntervalMs = MIN_INTERVAL_MS, intervalMs = MIN_INTERVAL_MS,
} = {}) {
  const { options, files } = parseArgs(argv, VALUE_FLAGS);
  if (!files.length) {
    write('Usage: node --env-file=../.env eval/score-transcript.js [--max-cost-gbp 1] [--summary-only] [--candidates-out <path>] [--show-quotes] <transcript.txt> ...');
    return 1;
  }
  const budget = createBudget(Number(options['--max-cost-gbp'] ?? 1), Number(options['--usd-per-gbp'] ?? undefined) || undefined);
  // The other kinds to look for (task P4-22): the same families and checks as BLUFF_KINDS.
  const families = kindsSettings({ BLUFF_KINDS: options['--kinds'] ?? '' }).listening;
  const out = options['--candidates-out'] ? assertOutsideRepo(options['--candidates-out']) : null;
  if (out) writeFileSync(out, '');
  if (!client) client = new (await import('@anthropic-ai/sdk')).default();
  const total = createTally();
  const deadline = Date.now() + Number(options['--max-minutes'] ?? 240) * 60 * 1000;
  let timedOut = false;
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    progress(`score: ${path.basename(file)}: started`);
    const tally = await scoreTranscript(text, {
      client, budget, intervalMs, realIntervalMs, deadline, prompt: analyserPrompt(families, { practise: Boolean(options['--practise']) }), names: namesFor(families),
      onCall: (calls) => { if (calls % 20 === 0) progress(`score: ${path.basename(file)}: ${calls} calls, spent about £${budget.spentGbp.toFixed(4)}`); },
      segmentSentences: Number(options['--segment-sentences'] ?? 2), wordsPerSecond: Number(options['--words-per-second'] ?? 2.5),
      onCandidate: (c) => {
        if (out) appendFileSync(out, `${JSON.stringify({ file: path.basename(file), ...c })}\n`);
        if (options['--show-quotes']) write(`  ${c.fallacy} ${c.confidence}: "${c.quote}"`);
      },
    });
    total.merge(tally);
    progress(`score: ${path.basename(file)}: done, ${tally.calls} calls`);
    write(options['--summary-only'] ? fileLine(file, tally) : formatTable(tally, path.basename(file)));
    timedOut = tally.timedOut;
    if (budget.stopped || timedOut) break;
  }
  if (options['--summary-only'] || files.length > 1) write(formatTable(total, `all ${files.length} files`));
  write(`spent about £${budget.spentGbp.toFixed(4)} of the £${(budget.capUsd / budget.usdPerGbp).toFixed(2)} cap${budget.stopped ? ': CAP REACHED, the run stopped early' : ''}${timedOut ? ': TIME LIMIT REACHED, the run stopped early' : ''}`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => { console.log(`score-transcript: ${error.message}`); process.exit(1); });
}
