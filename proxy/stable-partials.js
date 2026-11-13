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
