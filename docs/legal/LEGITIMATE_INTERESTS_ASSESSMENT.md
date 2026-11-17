# Legitimate interests assessment (draft)

**Draft: for Lewis and the solicitor. Not legal advice, not reviewed.** Task L-06; the ICO's three-part test
(purpose, necessity, balancing). Source: `bluff-eval/legal-risk-research.md` item 3. Facts are as the code
does them on 2026-11-17; the privacy page (`site/app/privacy/page.jsx`) has the detail.

## 1. Whose data, and what

- **The user:** their account (an internal ID and the sign-in service's object ID), their subscription status,
  their usage in seconds, the consent versions they accepted. These rest on the contract, not on this
  assessment.
- **The people heard** (the subject of this assessment): the speakers in the audio of the tab the user chose,
  or the user's own voice in practise mode. Their speech is sent, while the user listens, to ElevenLabs for
  transcription and the words to Anthropic for analysis. Bluff keeps none of it: no audio, no transcript, no
  flags on its servers, no speaker names, no voiceprints, and logs hold counts and timings only.
- **Political opinions** (Art. 9): debates and podcasts reveal them. See section 5.

## 2. Purpose test: is there a legitimate interest?

- **Bluff's interest:** to provide the service the user asked for, pointing out possible weak steps in the
  reasoning of what they listen to.
- **The user's interest:** understanding arguments better, and critical listening.
- **The wider interest:** better-informed public debate. This is real but secondary; the assessment does not
  rest on it.
- The "recognised legitimate interests" list (DUAA 2025 Sch 4, in force 5 February 2026) does not cover this,
  so this written assessment is needed. **Solicitor:** confirm.

## 3. Necessity test: is the processing needed, and is there a less intrusive way?

- The audio must be transcribed and the words analysed for the service to work at all; there is no way to point
  at a weak step without the words.
- **Minimised already:** audio is streamed, not stored; only about 600 characters around a flagged quote go to
  the explanation step; nothing is kept on Bluff's servers; no speaker identification; tab audio only after the
  user presses start, on one tab; never on live calls or meetings (task L-01, `extension/call-sites.js`).
- **Partly minimised:** ElevenLabs' "Improve the models for everyone" was switched off on 2026-11-17, so
  Bluff's audio is no longer offered for training. ElevenLabs may still keep audio for a period on Bluff's
  plan, and there is no processing agreement yet (research item 2); until there is, the necessity test is
  weaker. **Lewis:** the open action in `README.md`, item 1.

## 4. Balancing test: do the people heard's interests override Bluff's?

**For Bluff's interest:**
- Most of what users listen to is public speech: broadcast debates, parliamentary sessions, published
  interviews and podcasts, where speakers expect their words to be heard, discussed and criticised.
- Bluff comments on reasoning, never on the person: "possible", no verdicts, no character words (task L-03,
  `proxy/wording.js`), no fact-checking or lie detection (task L-04).
- Nothing is kept, so there is no profile, no history and no record about any speaker.

**Against:**
- The people heard are not told (Art. 14), and Bluff cannot tell them. Bluff relies on Art. 14(5)(b),
  "disproportionate effort", which is the ICO's "invisible processing" case, and that, with AI, makes a DPIA
  necessary (see `DPIA_OUTLINE.md`).
- Private speech (calls, meetings, a private conversation near a microphone) carries much higher expectations
  of privacy. Calls and meeting sites are blocked (L-01); the microphone in practise mode is for the user's own
  voice, with a notice asking them to practise where those near them know.
- Vendor retention and training (section 3).

**Draft conclusion** (for the solicitor to test): with the call-site block, nothing stored, no
identification, the "possible" wording and the vendor action done, the balance favours Bluff for public
speech. It does not for private speech, which the design keeps out.

**The public notice, "If you were heard by Bluff"** (draft wording, **Lewis, Solicitor**):

> Bluff is a tool that listens, for its user, to the audio of a video or broadcast they chose, and points out
> where a step in an argument may be weak. If your words were in that audio, they were transcribed and
> analysed while the user listened. Bluff does not keep the audio, the transcript or its notes, does not try
> to identify who is speaking, and builds no profile of anyone. You can object or ask us anything at
> [contact]. Bluff never listens to live calls or meetings.

## 5. Political opinions (Art. 9)

- For politicians and public figures speaking in public, Art. 9(2)(e), "manifestly made public", is likely
  available. The CJEU reads it narrowly: the person must have chosen to make it public (*Meta v
  Bundeskartellamt*, C-252/21).
- It does not cover private people, or guests who are not public figures. Bluff processes their words
  transiently and keeps nothing; **Solicitor:** whether that is enough, or another Art. 9 condition is needed.

## 6. Review

Review this when: a vendor changes; anything starts being stored (moment cards stay on the device; on-device
history in the web app, P4-11); practise mode or the phone microphone ships; or every 12 months.
