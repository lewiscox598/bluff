// Latency log for one connection (task 7). Every time is Date.now() in ms on this one machine: the
// extension and the proxy share the clock, so times from both can be subtracted directly.
//
// Speech end comes from Scribe's word timestamps (include_timestamps=true), which arrive with the
// committed segment. They are seconds of audio from the start of the stream. Frame n of the stream
// holds audio from n * 100 ms to (n + 1) * 100 ms, and the offscreen document reports when it sent
// each frame, so a word ending at t seconds was spoken at
//   sent[n] - ((n + 1) * 100 - t * 1000) ms, where n = floor(t * 10).
// That is the time the audio left the worklet, minus how long its frame took to fill. It leaves out
// the small delay inside Chrome between the tab playing the audio and the worklet receiving it.
//
// A flag's line is logged once it has rendered and its segment has committed, whichever is later.
// close() logs any that never completed, then the summary.
import { normaliseQuote } from './analyser.js';

const FRAME_MS = 100;
const KEEP_MS = 120000; // Partials, stable sentences and commits older than this are dropped.

// Stages in pipeline order, each measured from the stage before it that has a time.
export const STAGES = [
  ['frameSent', 'frame sent'],
  ['frameReceived', 'frame received'],
  ['firstPartial', 'first partial'],
  ['stable', 'ready'],
  ['committed', 'committed'],
  ['callStart', 'analyser start'],
  ['callEnd', 'analyser end'],
  ['flagSent', 'flag sent'],
  ['received', 'content received'],
  ['rendered', 'rendered'],
];

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

const seconds = (ms) => (ms === null || ms === undefined ? '-' : (ms / 1000).toFixed(2));

// Finds the last place the quote's words occur in the timestamped words. Returns the end time in
// seconds of the quote's last word, or null.
export function quoteEnd(words, quote) {
  const target = normaliseQuote(quote).split(' ').filter(Boolean);
  if (!target.length) return null;
  const tokens = [];
  for (const w of words) {
    for (const token of normaliseQuote(w.text).split(' ').filter(Boolean)) tokens.push({ token, end: w.end });
  }
  for (let i = tokens.length - target.length; i >= 0; i -= 1) {
    if (target.every((t, j) => tokens[i + j].token === t)) return tokens[i + target.length - 1].end;
  }
  return null;
}

// showText: include quote text in log lines. Off in production (task P3-05), where logs hold no transcript.
export function createLatencyLog({ log = console.log, now = Date.now, showText = true } = {}) {
  const sent = [];
  const received = [];
  const partials = [];
  const stables = [];
  const commits = [];
  let words = [];
  const flags = new Map();
  const totals = [];
  let shown = 0;
  let retracted = 0;
  const stageTimes = Object.fromEntries(STAGES.map(([key]) => [key, []]));

  const trim = (list) => {
    const cutoff = now() - KEEP_MS;
    while (list.length && list[0].at < cutoff) list.shift();
  };
  const firstContaining = (list, key) => list.find((x) => x.norm.includes(key))?.at ?? null;

  function speechEnd(end) {
    const n = Math.floor(end * 1000 / FRAME_MS);
    const fill = (n + 1) * FRAME_MS - end * 1000;
    if (sent[n] === undefined) return null;
    return { at: sent[n] - fill, frame: n };
  }

  function finish(f, complete) {
    flags.delete(f.id);
    const end = f.wordEnd === null ? null : speechEnd(f.wordEnd);
    const t = {
      speechEnd: end?.at ?? null,
      frameSent: end ? sent[end.frame] : null,
      frameReceived: end ? received[end.frame] ?? null : null,
      firstPartial: firstContaining(partials, f.key),
      stable: firstContaining(stables, f.key),
      committed: firstContaining(commits, f.key),
      callStart: f.callStart,
      callEnd: f.callEnd,
      flagSent: f.flagSent,
      received: f.receivedAt,
      rendered: f.renderedAt,
    };
    const total = t.speechEnd !== null && t.rendered !== null ? t.rendered - t.speechEnd : null;
    // Each stage from the latest earlier time, so the parts add up to the total. The commit can come
    // after the flag when the flag came from a stable partial; it is then shown but left out.
    let previous = t.speechEnd;
    const parts = [];
    for (const [key, label] of STAGES) {
      const at = t[key];
      if (at === null || at === undefined) { parts.push(`${label} -`); continue; }
      if (key === 'committed' && t.callStart !== null && at > t.callStart) {
        parts.push(`${label} (after the flag, +${seconds(at - (t.speechEnd ?? at))} s from speech end)`);
        continue;
      }
      const step = previous === null ? null : at - previous;
      parts.push(step === null ? `${label} ?` : `${label} +${seconds(step)}`);
      if (step !== null && complete && total !== null) stageTimes[key].push(step);
      previous = at;
    }
    if (complete && total !== null) totals.push(total);
    let where = 'speech end not found in the word timestamps';
    if (f.wordEnd !== null) {
      where = t.speechEnd === null
        ? `speech end unknown: no send time for the frame at ${f.wordEnd.toFixed(2)} s of audio`
        : `speech end ${new Date(t.speechEnd).toISOString()} (word end ${f.wordEnd.toFixed(2)} s of audio)`;
    }
    // Short lines, because App Service's log cuts each line at about 255 characters (task P3-08d): the
    // headline with the total, then the stages in two halves (audio to transcript, analyser to render), and
    // the quote on its own line in local debug only.
    const split = STAGES.findIndex(([key]) => key === 'callStart');
    log(`latency: flag ${f.id} ${complete ? '' : 'INCOMPLETE '}"${f.fallacy}" total ${seconds(total)} s | ${where}`);
    log(`latency: flag ${f.id} stages 1/2: ${parts.slice(0, split).join(' | ')}`);
    log(`latency: flag ${f.id} stages 2/2: ${parts.slice(split).join(' | ')}`);
    if (showText) log(`latency: flag ${f.id} quote "${f.quote}"`);
  }

  function check(f) {
    if (f.renderedAt !== null && f.wordEnd !== null) finish(f, true);
  }

  return {
    frameSent(n, at) { sent[n] = at; },
    frameReceived(n, at) { received[n] = at; },
    partial(text, at = now()) { partials.push({ norm: normaliseQuote(text), at }); trim(partials); },
    stable(sentence, at = now()) { stables.push({ norm: normaliseQuote(sentence), at }); trim(stables); },
    committed(text, at = now()) { commits.push({ norm: normaliseQuote(text), at }); trim(commits); },
    // Word timestamps for a committed segment.
    // offsetSeconds: where this Scribe session's audio starts in the whole stream (0 unless reconnected).
    words(list, offsetSeconds = 0) {
      const timed = (list ?? []).filter((w) => w.type === 'word' && typeof w.end === 'number').map((w) => ({ ...w, end: w.end + offsetSeconds }));
      words = words.concat(timed).slice(-2000);
      for (const f of [...flags.values()]) {
        if (f.wordEnd === null) f.wordEnd = quoteEnd(words, f.quote);
        check(f);
      }
    },
    flagSent(flag, { callStart, callEnd, flagSent }) {
      const f = {
        id: flag.id, quote: flag.quote, fallacy: flag.fallacy, key: normaliseQuote(flag.quote),
        callStart, callEnd, flagSent, receivedAt: null, renderedAt: null, wordEnd: quoteEnd(words, flag.quote),
      };
      flags.set(f.id, f);
      shown += 1;
    },
    // A shown flag withdrawn by the analyser. It drops out of the timelines.
    retracted(id) {
      retracted += 1;
      if (flags.delete(id)) log(`latency: flag ${id} retracted before its timeline completed`);
    },
    rendered(id, receivedAt, renderedAt) {
      const f = flags.get(id);
      if (!f) return;
      f.receivedAt = receivedAt;
      f.renderedAt = renderedAt;
      check(f);
    },
    close() {
      for (const f of [...flags.values()]) finish(f, false);
      log(`latency summary: ${retracted} of ${shown} flags retracted`);
      if (!totals.length) {
        log('latency summary: no complete flag timelines');
        return;
      }
      const stat = (values) => `median ${seconds(percentile(values, 50))} s, p90 ${seconds(percentile(values, 90))} s, worst ${seconds(Math.max(...values))} s`;
      log(`latency summary: ${totals.length} flags, speech end to render ${stat(totals)}`);
      for (const [key, label] of STAGES) {
        if (stageTimes[key].length) log(`latency summary:   ${label}: ${stat(stageTimes[key])} (${stageTimes[key].length} flags)`);
      }
    },
  };
}
