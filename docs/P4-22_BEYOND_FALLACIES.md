# P4-22: beyond fallacies (design note)

Task P4-22 (product track; DECISIONS.md, "Record the research and new directions"). Plan only; nothing is
built. Decisions for Lewis are marked **Lewis**. The legal checks refer to `bluff-eval/legal-risk-research.md`
(items 1 to 13) and to what L-01 to L-06 already put in place.

## The idea, and what does not change

Four new kinds of note, beside the twelve fallacies, and an argument map after listening:

1. **Question dodging:** an answer that may not address the question asked.
2. **Persuasion tactics:** techniques that may push rather than reason (for example a false sense of urgency,
   a bandwagon appeal, or a repeated slogan in place of a reason).
3. **Unsupported claims and numbers without context:** a claim given with no reason or source in what was
   said, or a figure given with nothing to compare it with.
4. **Loaded language:** word choices that may carry a judgement the argument has not earned.
5. **An argument map:** after listening, the main claims, the reasons given for them, and where reasons were
   missing or answered.

What does not change: every note is "possible"; no verdicts and no character words (`proxy/wording.js`, L-03);
Bluff does not check facts or detect lies (L-04); every generated text is labelled as AI (L-02); nothing is
stored on Bluff's servers; never on live calls (L-01).

## Shared approach

- **One analyser call, more kinds.** Each call already reads the last 30 seconds. The new kinds join the same
  call as new categories, each with a definition, conditions and "not this" cases, written in a new
  `docs/BEYOND_FALLACIES.md` like `docs/FALLACIES.md`. One call keeps the cost and the latency close to today's;
  a second call per window would double both. **Lewis:** one call (recommended), or separate calls if quality
  needs it after measuring.
- **Kinds are off by default** and switched on one at a time (a setting per kind), each after its own sample is
  measured and its wording approved by Lewis, as the fair version was (P4-18).
- **The same pipeline:** the confidence floor, the second check (verifier) for proposals near the floor, the
  wording check on every reason, and dedupe by quote.
- **Labels in the UI** say what kind a note is ("Possible dodge", "Possible loaded word"), never "fallacy" for
  the new kinds, and the panel can filter by kind.

## 1. Question dodging

- **Detection:** the window holds a question and what follows it. Without speaker labels (Bluff does no speaker
  identification, and should keep it that way: research item 3, voice must not become biometric), the model
  infers the turn from the text ("You were asked whether... Well, what I would say is..."). It flags only when
  a clear, answerable question is followed by an answer that turns to another subject without returning to it.
  Interviews and debates suit it; monologues never produce it.
- **Wording:** about the answer, never the person: "Possible dodge: the answer may not address the question,
  which asked whether the scheme will be delayed." Never "evaded", "refused to answer", "avoided". Short answers
  that do answer are not dodges.
- **Prompt and cost:** a longer window helps (questions can be long), so the window may need to grow to about
  45 seconds for this kind only: about +10 to 20% input tokens, cached at $0.01 per million on Haiku, so under
  a penny an hour. Output grows with the flags: estimate +$0.005 an hour. Measured before switching on.
- **UI:** a note in the panel and the B like a fallacy, with the question quoted beside the answer.
- **Legal checks:** reputational (item 4): "dodged" is a claim about conduct, so the wording stays on the answer;
  the wording check adds "evade", "evasive", "refused to answer". Political opinions (item 3): unchanged.
  Cards (P4-19): a dodge card shows both quotes, so the answer is never shown without its question.

## 2. Persuasion tactics

- **Detection:** a short, defined list, like the twelve fallacies: false urgency ("you must decide tonight"),
  bandwagon ("everyone is switching"), a slogan repeated in place of a reason, a vivid single story in place of
  evidence. Several overlap with the twelve (appeal to emotion, hasty generalisation); the definitions say which
  wins, so one passage gets one note.
- **Wording:** "may": "Possible false urgency: this may press for a quick decision without saying why it cannot
  wait." Never "manipulates" or "manipulative" (both are already caught by the wording check, L-03).
- **Prompt and cost:** about 4 definitions (+600 cached tokens, negligible); output as above. Estimate +$0.005
  an hour.
- **UI:** as fallacies, with the kind label.
- **Legal checks:** item 4 as above; marketing (item 7): the site must not say Bluff "detects manipulation" or
  "spin". The L-04 claims test gains those words.

## 3. Unsupported claims and numbers without context

- **Detection:** a claim that something is so, with no reason, example or source in what was said nearby; or a
  figure ("40% more", "£2 million") with no comparison, time or base. The model sees only 30 seconds, so a
  source given earlier may be missed: notes of this kind need a high floor and the second check.
- **Wording:** about what was said, never about truth: "No reason or source was given for this in what Bluff
  heard." and "This number may need context: compared with what, and over what time?" Never "unsupported" alone,
  "unproven", "false", "made up", "dubious". The note always says "in what Bluff heard", because the source may
  have been given before Bluff started or elsewhere.
- **Prompt and cost:** the same call; these may be the most frequent notes, so the floor matters most. Estimate
  +$0.01 an hour; measured.
- **UI:** a quieter style (an outline, not the ochre mark), and **Lewis:** whether they show live or only in
  "Let's break it down", where they are less likely to read as an accusation.
- **Legal checks:** this is the kind closest to fact-checking, so the L-04 line ("doesn't check facts") must be
  next to it; the wording check adds "unproven", "made up", "baseless", "dubious", "bogus". Item 4: a card of
  this kind always includes "in what Bluff heard".

## 4. Loaded language

- **Detection:** single words or short phrases with a strong connotation used where a neutral word would make
  the same point ("a scheme to grab", "invasion" of tourists). The model proposes the word and a neutral
  alternative.
- **Wording:** "Possible loaded word: 'grab' may carry a judgement. A neutral word would be 'take'." The note is
  about the word, never the speaker's motive.
- **Prompt and cost:** short outputs; estimate +$0.003 an hour.
- **UI:** the word itself marked (not the whole sentence), with the neutral alternative.
- **Legal checks:** low risk for reputation, but political (item 3): loaded words are often contested, and
  Bluff must not appear to take sides. **Lewis:** whether to show this kind at all on political content, or only
  in practise mode (P4-21), where it helps the user's own speech.

## 5. An argument map

- **What it is:** after listening, in "Let's break it down": the main claims, the reasons given for each, the
  objections raised, and the notes Bluff made, linked to the moments they were said.
- **Detection, and the hard part:** a map needs the whole session's reasoning. Today nobody keeps it: the API
  holds about 30 seconds at a time and the extension gets flags only. Options:
  - **A. A running outline in the API's memory** (recommended): every few minutes the analyser also returns a
    short outline update of the claims and reasons in its window (a few lines, not the words); the session keeps
    the outline in memory only and sends it to the panel; it is gone when the session ends. Nothing stored, as
    today.
  - **B. The extension keeps the transcript** in the panel's memory and asks for the map at the end. This means
    sending the transcript to the browser, a privacy and size change.
  **Lewis:** A (recommended) or B.
- **Wording:** the map shows "claims made" and "reasons given", never "true", "won", "lost" or a score; missing
  reasons appear as "no reason given in what Bluff heard".
- **Prompt and cost:** option A adds a small outline output every few minutes (about 100 tokens) and one map
  call at the end on Claude Sonnet (about 3,000 in and 1,000 out, about $0.016 a session). Estimate +$0.02 an
  hour.
- **UI:** a simple list or tree in the breakdown, by keyboard and screen reader first; a visual map later.
- **Legal checks:** the map is a summary of a person's argument, so the accuracy principle (item 8, Art.
  5(1)(d)) applies: label it as AI-made (L-02), say it is an outline of what Bluff heard, and keep it on the
  device. A shared map follows the card rules (P4-19, L-03).

## Cost overall

Today's analyser costs about $0.054 an hour of listening (measured in P4-21). With all four kinds in the same
call and the map, the estimate is about $0.08 to $0.10 an hour for the analyser, so a listening hour goes from
about $0.51 to about $0.54, roughly £0.45 with the second check. Each kind is measured on a sample before it is
switched on (`proxy/eval/score-transcript.js`, as for P4-18 and P4-21).

## Tasks

1. **P4-22a: definitions.** `docs/BEYOND_FALLACIES.md`, written like `docs/FALLACIES.md`, with conditions and
   "not this" cases; and the wording check's new words. **Check:** the parser test, as for the twelve.
2. **P4-22b: the analyser and the setting per kind**, all off. **Check:** prompt and validation tests; the
   wording tests over a fixed sample per kind; the off state unchanged; a measured cost sample with Lewis's
   go-ahead for the spend.
3. **P4-22c: the panel and the B** (kind labels, the filter, quieter style for unsupported claims). **Check:**
   keyboard tests, screenshots in both themes.
4. **P4-22d: the argument map** (option A or B). **Check:** nothing stored (the session holds it in memory only;
   a test that it is gone after close), the keyboard order, and the wording.
5. **P4-22e: copy and legal.** The site's claims test gains "manipulation", "spin" and similar; the privacy page
   and the AI note (`docs/legal/AI_LITERACY_AND_LIMITS.md`) describe the new kinds. **Check:** Lewis's sign-off
   per kind, recorded in DECISIONS.md, before each is switched on.

## Decisions for Lewis

1. One analyser call for all kinds (recommended), or separate calls.
2. The order to switch kinds on (suggested: loaded language in practise mode first, then dodging, then
   persuasion tactics, then unsupported claims).
3. Unsupported claims live, or only in the breakdown (recommended: only in the breakdown at first).
4. Loaded language on political content, or only in practise mode at first (recommended).
5. The argument map: option A, a running outline in memory (recommended), or B, the transcript in the panel.
