// Finds the stable sentences in Scribe's partial transcripts, so the analyser need not wait for a
// commit during continuous speech. A sentence is stable when all of these hold:
// - it ends in . ? or ! (followed by a space or the end of the partial);
// - it ends before the last few tokens of the partial, which Scribe may still revise
//   (max_tokens_to_recompute, echoed in session_started). Tokens are estimated as words at
//   WORDS_PER_TOKEN, so 5 tokens is 4 words (decision of 2026-11-08);
// - it is unchanged, at the same position, in the previous partial.
// Only a leading run of such sentences counts, so stable text is always a prefix of the partial.

export const DEFAULT_RECOMPUTE_TOKENS = 5;
export const WORDS_PER_TOKEN = 0.75; // A common rule of thumb for English text. Rounded up, so never zero words for one token.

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

// Character index where the last `count` words of the text begin.
function tailStart(text, count) {
  const starts = [...text.matchAll(/\S+/g)].map((m) => m.index);
  if (starts.length <= count) return 0;
  return starts[starts.length - count];
}

export function createPartialTracker({ recomputeTokens = DEFAULT_RECOMPUTE_TOKENS } = {}) {
  let tokens = recomputeTokens;
  let previous = [];
  let stable = [];

  return {
    setRecomputeTokens(value) {
      if (Number.isInteger(value) && value >= 0) tokens = value;
    },
    // Takes the latest partial. Returns the stable text and the sentences that became stable now.
    update(partial) {
      const current = splitSentences(partial);
      const limit = tailStart(partial, Math.ceil(tokens * WORDS_PER_TOKEN));
      const next = [];
      for (let i = 0; i < current.length; i += 1) {
        if (current[i].end > limit || previous[i]?.text !== current[i].text) break;
        next.push(current[i].text);
      }
      previous = current;
      const added = next.filter((s, i) => stable[i] !== s);
      stable = next;
      return { text: stable.join(' '), added };
    },
    // A commit ends the segment; the next partial starts a new one.
    reset() {
      previous = [];
      stable = [];
    },
  };
}
