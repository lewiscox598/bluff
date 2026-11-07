// Fallacy analyser. Stub: task 5 adds the model call, rate limit, confidence floor and dedupe.
//
// Interface, using plain objects:
//   input:  { text }, the last 30 seconds or so of committed transcript
//   output: an array of flags, empty when nothing is clear
//   flag:   { quote, fallacy, explanation, confidence }

export async function analyse({ text }) {
  return [];
}
