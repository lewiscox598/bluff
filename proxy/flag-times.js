// Times for flags (task P3-12-pre): where each flagged quote starts and ends in the captured audio, so
// the extension can replay it in the video. Times are in audio seconds since capture started: Scribe's
// word times plus the offset of the Scribe session they came from (scribe-relay.js), so they carry on
// across reconnections.
//
// A flag whose words are already committed gets start and end when it is sent. A flag found in ready
// partial text has no word times yet; it waits, and when its words commit a { type: 'flag-times', id,
// start, end } message follows. If the quote cannot be found in the words (Scribe's text can differ from
// the partial the analyser saw), no times are sent and the extension shows the time since listening
// started, with no Jump.
//
// Nothing is stored: the recent words live in memory for the session only, and are never logged. The
// log gets counts.
import { SAME_QUOTE_OVERLAP, normaliseQuote } from './analyser.js';

export const MAX_WORDS = 2000; // About ten minutes of speech, far more than the analyser's 30 s window.
export const PATIENCE = 2; // Batches of committed words a waiting flag is checked against before it gives up.

const round = (seconds) => Math.round(seconds * 100) / 100;

// The latest stretch of the timed words that matches the quote: at least SAME_QUOTE_OVERLAP of the
// quote's words, the same rule the analyser uses for a quote that Scribe has revised. Returns
// { start, end } from the first to the last matching word in that stretch, or null.
export function quoteSpan(words, quote) {
  const target = normaliseQuote(quote).split(' ').filter(Boolean);
  if (!target.length) return null;
  const tokens = [];
  for (const w of words) {
    for (const token of normaliseQuote(w.text ?? '').split(' ').filter(Boolean)) tokens.push({ token, start: w.start, end: w.end });
  }
  const need = Math.ceil(target.length * SAME_QUOTE_OVERLAP);
  const width = Math.min(tokens.length, target.length);
  // The window with the most matching words wins; on a tie, the latest one, where the flag came from.
  let best = null;
  for (let i = tokens.length - width; i >= 0 && width > 0; i -= 1) {
    const window = tokens.slice(i, i + width);
    const left = new Map();
    for (const t of target) left.set(t, (left.get(t) ?? 0) + 1);
    const hits = window.map(({ token }) => {
      const n = left.get(token) ?? 0;
      if (n > 0) left.set(token, n - 1);
      return n > 0;
    });
    const score = hits.filter(Boolean).length;
    if (score >= need && (!best || score > best.score)) best = { score, window, hits };
  }
  if (!best) return null;
  const first = best.window[best.hits.indexOf(true)];
  const last = best.window[best.hits.lastIndexOf(true)];
  return { start: round(first.start), end: round(last.end) };
}

// send(message): called with each flag-times message.
export function createFlagTimes({ send, maxWords = MAX_WORDS, patience = PATIENCE } = {}) {
  let words = [];
  const waiting = new Map(); // id -> { quote, batches }
  const counts = { atSend: 0, later: 0, unmatched: 0 };

  return {
    // Returns copies of the flags, with start and end on those whose words are already committed.
    attach(flags) {
      return flags.map((flag) => {
        const span = quoteSpan(words, flag.quote);
        if (span) { counts.atSend += 1; return { ...flag, ...span }; }
        waiting.set(flag.id, { quote: flag.quote, batches: 0 });
        return { ...flag };
      });
    },
    // A batch of committed words from Scribe, with its session's offset in seconds.
    words(list, offsetSeconds = 0) {
      const timed = (list ?? []).filter((w) => w.type === 'word' && typeof w.start === 'number' && typeof w.end === 'number')
        .map((w) => ({ text: w.text, start: w.start + offsetSeconds, end: w.end + offsetSeconds }));
      if (!timed.length) return;
      words = words.concat(timed).slice(-maxWords);
      for (const [id, entry] of waiting) {
        const span = quoteSpan(words, entry.quote);
        if (span) {
          waiting.delete(id);
          counts.later += 1;
          send({ type: 'flag-times', id, ...span });
        } else if ((entry.batches += 1) >= patience) {
          waiting.delete(id);
          counts.unmatched += 1;
        }
      }
    },
    forget(id) {
      waiting.delete(id);
    },
    // Flags still waiting when the session ends count as unmatched.
    summary() {
      return `flag times: ${counts.atSend} at send, ${counts.later} later, ${counts.unmatched + waiting.size} unmatched`;
    },
  };
}
