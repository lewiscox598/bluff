// Finds the complete sentences in Scribe's partial transcripts. Since task P2-07c a sentence is
// ready for the analyser as soon as it ends in . ? or ! (followed by a space or the end of the
// partial) in the latest partial. The earlier rule, which also waited for two unchanged partials and
// kept clear of the tokens Scribe may still revise, was dropped to save about a second. A flag whose
// quote Scribe later revises away is retracted by the analyser instead.

// Complete sentences, in order. "4.5" does not end a sentence, because no space follows the stop.
export function splitSentences(text) {
  const sentences = [];
  const pattern = /[\s\S]*?[.?!]+(?=\s|$)/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const sentence = match[0].trim();
    if (sentence) sentences.push({ text: sentence, end: match.index + match[0].length });
  }
  return sentences;
}

// Words that usually mean the speaker is carrying the argument on into the next sentence.
export const CONNECTIVES = ['and', 'so', 'then', 'because', 'but', 'which', 'therefore', 'thus', 'hence', 'or', 'since'];

// Ready text with an optional hold (task P2-07d, off by default): the newest complete sentence is
// held back until the partial shows a word after it, so a fallacy spread over two sentences is not
// judged on its first half alone. It is released as soon as that next word is not a connective, or
// after holdMs at most. Checked on each partial, so the hold ends at the first partial after holdMs.
export function createReadyText({ holdMs = 0 } = {}) {
  let held = null; // { text, since }
  return {
    update(partial, now = Date.now()) {
      const sentences = splitSentences(partial);
      if (!holdMs || !sentences.length) { held = null; return sentences.map((s) => s.text).join(' '); }
      const newest = sentences.at(-1);
      if (held?.text !== newest.text) held = { text: newest.text, since: now };
      const next = partial.slice(newest.end).trim().split(/\s+/)[0]?.toLowerCase().replace(/[^\p{L}]/gu, '');
      const release = now - held.since >= holdMs || (next && !CONNECTIVES.includes(next));
      return (release ? sentences : sentences.slice(0, -1)).map((s) => s.text).join(' ');
    },
    reset() { held = null; },
  };
}
