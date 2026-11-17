// Bluff's wording rule in code (tasks P4-18 and L-03; bluff-eval/legal-risk-research.md, item 4): a note may
// say a step "may be" weak, and never rule on anyone. Text that calls something wrong, false or a lie, gives a
// verdict, or speaks of a person's character or honesty (liar, dishonest, corrupt, fraud, manipulative...), or
// says someone evaded a question or a claim is unproven or made up (task P4-22), is
// left out wherever Bluff shows model text: the analyser's reasons, explanations, fair versions, questions,
// and (extension/share.js keeps an exact copy, checked by a test) moment cards and summaries.
//
// The fallacies' own names are not verdicts, so "false dilemma" (and its usual other names) is taken out of
// the text before it is checked.
export const VERDICT = /\b(wrong|incorrect|false(hood)?|untrue|lies?|lied|lying|liars?|dishonest\w*|misleading|misled|deceiv\w*|deceptive|verdict|ruling|stupid|idiot\w*|fool\w*|ignorant|hypocri\w*|propaganda|disinformation|misinformation|fake|corrupt\w*|crook\w*|fraud\w*|cheat\w*|con (artist|man|men)|manipulat\w*|untrustworthy|bad faith|scam\w*|shameless\w*|disgrace\w*|evad(e|ed|es|ing)|evasion|evasive|refused to answer|unproven|made up|baseless|dubious|bogus)\b/i;
export const FALLACY_NAMES_IN_TEXT = /\bfalse (dilemma|dichotomy|choice)s?\b/gi;

export function rulesOnSomeone(text) {
  return typeof text === 'string' && VERDICT.test(text.replace(FALLACY_NAMES_IN_TEXT, ''));
}
