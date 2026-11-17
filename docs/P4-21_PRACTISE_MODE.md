# P4-21: practise mode (design note)

Task P4-21 in docs/PHASE4_PLAN.md (product track, direction 4 in DECISIONS.md, 2026-11-17). This note is the
plan; nothing is built yet. Decisions for Lewis are marked **Lewis**.

## What it is

Practise mode turns Bluff on the person's own speech. They answer a question out loud (an interview question, a
debate motion, a point they want to make at a meeting), and Bluff points out where a step in their own
reasoning may be weak, with a stronger way to make the point. It is coaching, not listening in on others.

## Where it runs, and in what order

Practise mode needs the microphone, which the extension does not use and the web app and phone apps do not have
yet (P4-08 onward, P4-14). So:

1. **First: a practice page on the website** (`/practise`), signed in, in any modern browser on a computer or
   phone. A microphone works in Chrome, Edge, Firefox and Safari alike, so this is the one Bluff feature not
   tied to Chrome. The site's Permissions-Policy allows the microphone on that page only (today it is
   `microphone=()` everywhere); the CSP is unchanged.
2. **Then the phone apps**, through the microphone path P4-14 builds.
3. **Not the extension.** A microphone from the side panel needs an offscreen document with the user-media
   reason and its own permission prompt; it adds risk to the extension for little gain over the website.

**Lewis:** website first, then phones, not the extension (recommended).

## A practice session

1. **Choose a prompt, or bring your own.** A short built-in list of invented interview questions and debate
   motions ("Should the town build a bypass?"), shown on the device; or "My own topic". **Lewis:** a built-in
   list (recommended) or none.
2. **The notice, once** (see Consent), then the browser's own microphone prompt.
3. **Speak.** A clear "Recording" state with a timer and a Stop button; a level meter shows the microphone hears
   them. Pressing Stop, or "Done with this answer", ends the answer.
4. **Feedback after each answer**, not during it: interrupting someone mid-answer would make them worse at
   answering. **Lewis:** after each answer (recommended), or live notes as the extension shows them.
5. **Another answer, or finish.** A session can hold several answers; the summary at the end lists every note.

## What the feedback looks like

The same analyser and checks as listening, with a practice variant of the prompts, in the second person and in
the same "possible" voice:

- **Your words**, quoted as transcribed, with the weak step marked in ochre (the brand's mark, as on the site).
- **"This step may be weak: possible false dilemma."** and one plain sentence why.
- **"A stronger way to make your point":** the fair version of P4-18, turned to coaching. It states the point
  at its strongest, in the person's own terms, without the weak step. The wording check of P4-18 applies, and
  the practice check adds that it never says the person is wrong, bad or failed.
- **"A question you might be asked":** the P4-18 question, from the listener's side.
- **The summary:** the session's notes in order, the kinds that came up most, and one line on each kind to work
  on. It is shown, not stored; "Save as text" keeps a copy on the device if the person wants it.
- With no notes: "Bluff noticed no weak steps in this answer. It can miss things, so it is worth a second
  listen." Never "Perfect" or a score. No points or badges, as in P4-20.

## Privacy

- **It is the person's own voice**, which is personal data. It is handled exactly as tab audio is today: sent
  to the transcription processor (ElevenLabs) and the analysis (Anthropic) while they speak, and not kept by
  Bluff. No recording is saved, on the device or the server. The processor list does not change.
- **Bystanders:** a microphone also hears anyone nearby. The notice asks the person to practise where others
  know, and practise mode is worded and built for one speaker. Decision 4 (microphone listening) and its
  solicitor review cover this too.
- **What is kept:** the usage seconds for the cap, as for listening, and the consent record. Nothing about what
  was said.
- **Logs** hold counts and timings only, as now.

## Consent and its wording

A separate notice, with its own version in the existing consent record (as `consent-version.js` does for tab
listening), shown before the microphone is first used and again when its wording changes. Draft wording, for
Lewis and the solicitor:

> **Practise with your microphone.** While you practise, Bluff hears your microphone and sends what it hears
> for transcription and analysis, to point out where a step in your reasoning may be weak. Bluff does not keep a
> recording. Practise somewhere the people near you know you are using it, as the microphone hears them too.
> Bluff suggests; it does not judge. [I understand] [Not now]

The privacy page gains a Draft block for practise mode before any of it is switched on.

## Cost per practice hour

The same transcription and analysis as listening, so the same price per hour of speech: about **$0.51 an hour**
(measured), plus about **£0.021 an hour** for the Sonnet check, so roughly **£0.43 an hour** at a deliberately low
$1.25 to the pound. Opened explanations, fair versions and questions add well under a penny an hour (P4-18:
$0.000228 per opened flag). The end-of-session summary is one Haiku call, about $0.001. Silence is not counted
towards the cap (the silence design note), and practice has more pauses than a broadcast, so the real cost per
practice hour is likely lower. **Check:** measured on a short scripted sample (invented speech, played into the
harness, never a real microphone) before it is switched on, as P4-18's cost was.

## The cap

- **Shared:** practice counts towards the same 20 hours a month (recommended to start). No database change: the
  usage table already counts seconds per account.
- **Separate:** a practice allowance of its own (for example 5 hours) needs a database migration and belongs
  with the pricing and tiers work after the competitor analysis. A migration is a stop-and-report item.

**Lewis:** shared cap (recommended), or a separate allowance decided with pricing.

## Tasks

1. **P4-21a: the practice page spike.** `/practise` behind a setting, the microphone on that page only, the
   notice, a fake microphone stream in the harness (invented speech), Stop. **Check:** a browser test that
   nothing starts without a press and the notice, that other pages still refuse the microphone, that Stop ends
   the stream, and the header test for every page.
2. **P4-21b: the practice analyser mode.** The connection says it is practice; the second-person prompts; the
   practice wording check. **Check:** prompt tests, wording tests over a fixed sample, the same cap counting,
   and the measured cost sample (with Lewis's go-ahead for the spend).
3. **P4-21c: feedback and summary.** After each answer, the summary, Save as text. **Check:** keyboard and
   screen-reader order tests, reduced motion, and the "no notes" wording.
4. **P4-21d: the phones**, after P4-14. **Check:** as P4-14's microphone checks, plus the practice notice.
5. **P4-21e: privacy and consent.** The notice and the privacy Draft to Lewis and the solicitor, with decision 4.
   **Check:** sign-off recorded in DECISIONS.md; practise mode stays off until then.

## Decisions for Lewis

1. Where first: the website, then phones, not the extension (recommended).
2. Feedback after each answer (recommended), or live.
3. The cap: shared 20 hours (recommended), or a separate allowance with pricing.
4. A built-in list of practice prompts (recommended), or none.
5. The consent wording above, for the solicitor's review with decision 4.

## Status and the measured cost (2026-11-17)

Built with the recommended defaults (website first, feedback after each answer, the shared 20-hour cap, a
built-in prompt list), behind `PRACTISE=off` in infra/deploy.sh and deploy-site.sh, so /practise answers 404
and the API accepts only the extension until Lewis and the solicitor sign off the notice. Before switching on:
run infra/site-practise-scope.sh (the site's token permission and callback), then set PRACTISE=on in both
scripts and deploy both.

**Measured cost** (proxy/eval/score-transcript.js, the real analyser, about 5.7 minutes of invented practice
answers at 2.5 words a second, 2026-11-17; results in ~/bluff-eval/): the analyser cost $0.0058 with the
practice prompt and $0.0051 with the listening prompt on the same text, so practice adds about **$0.007 an hour**
(from $0.054 to $0.061 for the analyser). A practice hour therefore costs about the measured listening hour,
**$0.51**, plus about £0.021 for the Sonnet check: **roughly £0.43 an hour**, less with the pauses that are not
counted. Opened explanations add under a penny an hour. The two runs spent about £0.009 of the £0.10 cap.
