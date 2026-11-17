# Data protection impact assessment (outline)

**Draft outline: for Lewis and the solicitor. Not legal advice, not reviewed.** Task L-06. Art. 35 applies
because Bluff's processing is "invisible" to the people heard (no Art. 14 notice) and uses innovative
technology (AI): both are on the ICO's list of processing likely to be high risk (research item 3). This
outline follows the ICO's DPIA template; each section names its source in the code or the drafts.

## 1. The need for a DPIA
Invisible processing plus AI, as above. Also: political opinions may be inferred from what is said (Art. 9).

## 2. The processing
- **Nature:** tab or microphone audio streamed to ElevenLabs (transcription), the words to Anthropic
  (analysis, explanations), results shown to the user. Nothing stored on Bluff's servers but account,
  subscription, usage seconds and consent records. Source: privacy page, "Audio while Bluff is listening" and
  "What Bluff keeps".
- **Scope:** volume (up to 20 hours a month per account), the categories of people (the user; the people
  heard, mostly public speakers), data kept (none of the audio or words), retention (`docs/RETENTION.md`).
- **Context:** users choose what to listen to; the people heard have no relationship with Bluff; some may be
  children or vulnerable people (see `CHILDREN_ASSESSMENT.md`).
- **Purposes:** see `LEGITIMATE_INTERESTS_ASSESSMENT.md`, section 2.

## 3. Consultation
Who is asked and how: the solicitor; a small user group; **Lewis:** whether to ask any public speakers.

## 4. Necessity and proportionality
Lawful basis (the LIA), minimisation (streamed, not stored; about 600 characters to the explanation step),
accuracy (flags are inferences, "possible", Art. 5(1)(d)), transparency (the privacy page, the "If you were
heard" notice, AI labels from task L-02), processors under Art. 28 contracts, international transfers.

## 5. Risks (to fill in: likelihood, severity, overall)
| # | Risk to people | Source |
|---|---|---|
| 1 | Private speech captured (calls, meetings, nearby people) | research item 1; L-01 block; practise notice |
| 2 | A vendor keeps or trains on voices | research item 2; training switched off at ElevenLabs on 2026-11-17; a processing agreement and retention period still open |
| 3 | A flag is wrong and harms a speaker's reputation, especially if shared | research item 4; L-03; moment cards behind a setting |
| 4 | Political opinions processed without an Art. 9 condition | LIA section 5 |
| 5 | Children's voices or children as users | `CHILDREN_ASSESSMENT.md` |
| 6 | A security breach of account data | security pass (DECISIONS.md); the data held is small |
| 7 | People cannot object, as they do not know | the public notice; `COMPLAINTS_PROCESS.md` |

## 6. Measures for each risk
To fill in against the table: the call-site block (L-01), vendor action and contract, the wording check
(L-03), AI labels and image marking (L-02), sharing off until review (P4-19d), the public notice, the
complaints process, security measures already in place.

## 7. Sign-off
Measures approved by, residual risks approved by, the solicitor's advice, whether the ICO must be consulted
(Art. 36, if high risk remains), and the review date. **Lewis, Solicitor.**
