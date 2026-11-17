# Bluff's AI: what it is and its known limits (draft)

**Draft: for Lewis and the solicitor. Not legal advice, not reviewed.** Task L-06 (deferred from L-02); EU AI
Act Art. 4 (AI literacy, since February 2025) and the research's item 5. A one-page note for anyone who works
on or supports Bluff, and the basis for the help text users see.

## What the AI is
- **Transcription:** ElevenLabs' speech-to-text turns the audio into words, live. It can mishear, especially
  names, accents and crosstalk. Cards say "Automatic transcript, may contain errors" (L-03).
- **Analysis:** Anthropic's Claude Haiku reads about 30 seconds of the latest words at a time, and proposes
  possible fallacies from twelve defined kinds (`docs/FALLACIES.md`), each with a one-line reason and a
  confidence. A second check (Claude Sonnet) reviews proposals near the floor before they are shown.
- **Explanations, fair versions, questions, summaries:** Claude Haiku, on request, from the flagged words and
  the text around them.

- **Other kinds of note** (task P4-22, each off until measured and approved): question dodging, persuasion
  tactics, claims with no reason given and numbers without context, and loaded words, defined in
  `docs/BEYOND_FALLACIES.md` and found in the same analyser call. They describe the shape of what was said,
  "in what Bluff heard", never whether it is true. Unsupported claims show only after listening.
- **The argument map** (task P4-22d, off until approved): an outline of the claims, reasons and objections,
  built every 30 seconds by Claude Haiku and merged by Claude Sonnet at the end, kept only in the side panel.

## Known limits
- **It can be wrong**, both ways: it misses weak steps, and it flags steps that are fine. A flag is a
  "possible" fallacy, a statistically informed guess, not a fact (ICO guidance on accuracy).
- **It does not check facts or detect lies** (L-04). It looks at the shape of an argument, not whether it is
  true.
- **The confidence figure** is the model's own estimate about one note, not a measure of Bluff's accuracy, and
  Bluff publishes no accuracy figure.
- **Context:** it sees about 30 seconds at a time, so it can miss an argument built over minutes, or a point
  answered later.
- **Transcription errors** carry through to the analysis.
- **The other kinds see 30 seconds at a time** too: a reason or a source given earlier, or before Bluff started,
  is missed, which is why those notes say "in what Bluff heard". A dodge needs the question and the answer in the
  same 30 seconds, and Bluff does not know who is speaking.
- **The map is only an outline** of what Bluff heard: it can merge two points, miss one, or misplace a reason.
- **Bias:** the models can reflect bias in their training; the wording rules (no verdicts, no character words,
  L-03) limit what can be said, not what is noticed.

## What Bluff does about it
"Possible" everywhere; no verdicts and no character words in code (`proxy/wording.js`); AI labels on every
generated text and machine-readable marking on images (L-02); a confidence floor and a second check; the user
can hide any flag; nothing is kept.

## Review
When a model or vendor changes, when a new kind of note is added (P4-22), and every 12 months.
