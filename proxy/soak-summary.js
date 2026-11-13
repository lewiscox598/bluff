// Prints the soak summary from a proxy log (task 8). Reads the log only; makes no network calls.
// Usage, from proxy/: node soak-summary.js <path to the proxy log>
//
// Pass criteria from HANDOFF.md: 10 minutes of continuous audio, no dropped connection, no unhandled
// errors, and flags within 3 s of speech end (median and worst reported).
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// Analyser blind time: stretches when calls were failing, so new speech went unanalysed. Each runs
// from the last successful call before a run of failed calls to the next successful call (or the end
// of the log). Retry lines are not failures in themselves.
export function blindStretches(lines) {
  const at = (l) => Date.parse(l.slice(0, 24));
  const stretches = [];
  let lastOk = null;
  let open = null;
  for (const line of lines) {
    if (/analyser: window /.test(line)) {
      if (open) { open.end = at(line); stretches.push(open); open = null; }
      lastOk = at(line);
    } else if (/analyser: (?:API error|could not reach|unusable response)/.test(line) && !line.endsWith('retrying once')) {
      open ??= { start: lastOk ?? at(line), failures: 0 };
      open.failures += 1;
    }
  }
  if (open) { open.end = at(lines.filter((l) => /^\d{4}-/.test(l)).at(-1)); open.unended = true; stretches.push(open); }
  return stretches.map((b) => ({ ...b, seconds: (b.end - b.start) / 1000 }));
}

function main() {
  const file = process.argv[2];
  if (!file) {
    console.log('Usage: node soak-summary.js <path to the proxy log>');
    process.exit(1);
  }
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n');
  const count = (pattern) => lines.filter((l) => pattern.test(l)).length;
  const matches = (pattern) => lines.map((l) => l.match(pattern)).filter(Boolean);

  // Audio: one line per second per connection, and a summary per 60 s.
  const seconds = matches(/\] frames=(\d+) bytes=(\d+) peak=([\d.]+)/);
  const summaries = matches(/summary \((?:60-second|final part), ([\d.]+) s\): expected (\d+) bytes\/s, actual (\d+), min (\d+), max (\d+), longest gap ([\d.]+) ms/);
  const bytesPerSecond = seconds.map((m) => +m[2]);
  const longestGap = Math.max(0, ...summaries.map((m) => +m[6]));
  const audioSeconds = seconds.length;

  const connections = count(/\] Connected: /);
  const disconnects = count(/\] Disconnected$/);
  const sessions = count(/Scribe session \d+ started/);
  const reconnects = count(/Scribe reconnect: opening session/);
  const scribeErrors = matches(/(Scribe (?:error|refused|connection error)[^\n]*)/).map((m) => m[1]);
  const failedStarts = count(/closed before starting/);

  const calls = count(/analyser: window /);
  const retries = count(/analyser: .*retrying once/);
  // Calls that still failed after any retry. The retry lines themselves are counted separately.
  const apiErrors = matches(/(analyser: (?:API error|could not reach|unusable response)[^\n]*)/).map((m) => m[1]).filter((l) => !l.endsWith('retrying once'));
  const flags = matches(/\] flag: (\{.*\})$/).map((m) => JSON.parse(m[1]));
  const retracted = count(/analyser: retracted flag/);
  const latency = lines.filter((l) => /latency summary/.test(l)).map((l) => l.replace(/^.*?latency summary:\s?/, ''));
  const incomplete = count(/latency: flag \d+ INCOMPLETE/);
  const crashes = matches(/^(\w*Error: .*|Uncaught .*|node:internal.*)$/).map((m) => m[1]);

  const minutes = (audioSeconds / 60).toFixed(1);
  console.log(`Soak summary for ${file}`);
  console.log(`Audio: ${minutes} min received (${audioSeconds} s); per second ${Math.min(...bytesPerSecond)} to ${Math.max(...bytesPerSecond)} bytes (expected 32000); longest gap between frames ${longestGap.toFixed(1)} ms`);
  console.log(`Extension connections: ${connections}, disconnects: ${disconnects} (1 and 1 means one clean session ended by stopping)`);
  console.log(`Scribe: ${sessions} session(s), ${reconnects} reconnect(s), ${failedStarts} failed start(s), ${scribeErrors.length} error line(s)`);
  scribeErrors.slice(0, 5).forEach((e) => console.log(`  ${e}`));
  console.log(`Analyser: ${calls} calls, ${retries} retries, ${apiErrors.length} failed call(s)`);
  apiErrors.slice(0, 5).forEach((e) => console.log(`  ${e}`));
  console.log(`Flags: ${flags.length} shown, ${retracted} retracted, ${incomplete} without a complete timeline`);
  const byFallacy = flags.reduce((acc, f) => ({ ...acc, [f.fallacy]: (acc[f.fallacy] ?? 0) + 1 }), {});
  Object.entries(byFallacy).forEach(([name, n]) => console.log(`  ${name}: ${n}`));
  console.log('Latency (speech end to render):');
  latency.forEach((l) => console.log(`  ${l}`));
  console.log(`Proxy crash lines: ${crashes.length}`);

  const blind = blindStretches(lines);
  const blindTotal = blind.reduce((sum, b) => sum + b.seconds, 0);
  console.log(`Analyser blind time: ${blindTotal.toFixed(0)} s in ${blind.length} stretch(es)${blind.length ? ':' : ''}`);
  blind.forEach((b) => console.log(`  from ${new Date(b.start).toISOString()} for ${b.seconds.toFixed(1)} s, ${b.failures} failed call(s)${b.unended ? ', still failing at the end of the log' : ''}`));

  const pass = audioSeconds >= 600 && connections === 1 && disconnects <= 1 && failedStarts === 0 && crashes.length === 0;
  console.log(pass
    ? 'Connection check: PASS (10 minutes or more, one connection, no failed Scribe starts, no proxy crash). Check the latency lines against the 3 s goal.'
    : 'Connection check: FAIL or incomplete. See the lines above.');
  if (blind.length) console.log(`Note: the analyser was blind for ${blindTotal.toFixed(0)} s (API failures). This is reported, not a fail.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
