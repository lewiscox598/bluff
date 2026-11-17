// Shared by the offline evaluation tools (task P3-13b): model prices, the cost cap, and the rule that their
// local files (transcripts, candidates, review lists) stay outside the repository.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// USD per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing (read 2026-11-16;
// Sonnet 5.5 added and the others re-read 2026-11-17). Haiku 5.5 for prompts up to 100,000 tokens (the
// analyser's are about 4,000); 5-minute cache writes. Cache reads on Opus and Sonnet 5.5 are 0.05x input.
export const PRICES = {
  'claude-haiku-5-5': { input: 0.10, cacheWrite: 0.125, cacheRead: 0.01, output: 0.50 },
  'claude-opus-5-5': { input: 4, cacheWrite: 5, cacheRead: 0.20, output: 20 },
  'claude-sonnet-5-5': { input: 2, cacheWrite: 2.5, cacheRead: 0.10, output: 10 },
};

// Dollars per pound for the cap. No rate is in the plan; 1.25 is a deliberately low figure, so a cap in
// pounds allows slightly fewer dollars than it would at a market rate, never more. --usd-per-gbp changes it.
export const DEFAULT_USD_PER_GBP = 1.25;

export function costUsd(usage = {}, model) {
  const p = PRICES[model];
  return ((usage.input_tokens ?? 0) * p.input + (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite
    + (usage.cache_read_input_tokens ?? 0) * p.cacheRead + (usage.output_tokens ?? 0) * p.output) / 1e6;
}

// A spending cap shared by every call of one run.
export function createBudget(capGbp, usdPerGbp = DEFAULT_USD_PER_GBP) {
  return {
    capUsd: capGbp * usdPerGbp, spentUsd: 0, stopped: false, usdPerGbp,
    add(usd) { this.spentUsd += usd; },
    // True if another call may start.
    allows() { if (this.spentUsd >= this.capUsd) this.stopped = true; return !this.stopped; },
    get spentGbp() { return this.spentUsd / this.usdPerGbp; },
  };
}

export function totalUsage(list) {
  const sum = { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 0 };
  for (const u of list) for (const k of Object.keys(sum)) sum[k] += u?.[k] ?? 0;
  return sum;
}

// Local output files must live outside the repository, so nothing with transcript text can be committed.
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export function assertOutsideRepo(file, repo = REPO) {
  const resolved = path.resolve(file);
  const relative = path.relative(repo, resolved);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    throw new Error(`${file} is inside the repository. Write it somewhere outside, for example ~/bluff-eval/.`);
  }
  return resolved;
}

// The value after a flag, or undefined; flags without values are read with has().
export function parseArgs(argv, valueFlags) {
  const options = {};
  const files = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (valueFlags.includes(arg)) {
      if (i + 1 >= argv.length) throw new Error(`${arg} needs a value`);
      options[arg] = argv[i += 1];
    } else if (arg.startsWith('--')) {
      options[arg] = true;
    } else {
      files.push(arg);
    }
  }
  return { options, files };
}

