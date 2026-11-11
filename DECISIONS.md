# Decisions

Kept by the orchestrator.

## Sessions

- Orchestrator: bluff-d3 [eeaf9b] since the restart on 2026-11-07 (was bluff-50 [1fabd4])
- Builder: bluff-80 [4f9158] since the restart on 2026-11-07 (was bluff-3d [568055])

## Lewis's decisions

- 2026-11-07: bluff-50 is the orchestrator and bluff-3d is the builder.
- 2026-11-07: HANDOFF.md and WORKFLOW.md are saved verbatim to the repo root by the orchestrator, as Lewis pasted them.
- 2026-11-07: the repo root is `Desktop/bluff`, with the HANDOFF.md layout inside it, instead of a `fallacy-detector/` folder. Project-scoped tools only load from the folder a session starts in.
- 2026-11-07: the Azure plugin is disabled in this project until Phase 3, because the Mac is already signed in to Azure and the plugin's server cannot run read-only. How to get read-only is decided in `docs/PHASE3_PLAN.md`. Lewis's Azure login is left as it is.
- 2026-11-07: Phase 0 gate passed and Phase 1 approved, to start once Lewis confirms the shadcn server is approved. The GitHub token and Stripe sign-in are deferred until needed.
- 2026-11-07: the callout's visual direction is approved as the basis for all other screens (editor's margin note, warm paper or ink, italic serif quote, one ochre accent, "Possible" before the fallacy name). The full Phase 1 review at the gate still stands.
- 2026-11-07: when callouts do not fit the player, show as many as fit and remove the oldest early, so the controls are never covered. Maximum stays 3. On small players a flag may show for under 8 seconds.
- 2026-11-07: the 8-second auto-dismiss timer pauses while a callout is hovered or has keyboard focus. This changes the fixed 8-second rule in HANDOFF.md for that case only.
- 2026-11-07: Phase 1 gate passed and Phase 2 approved, including the API spend for its tests and the 10-minute soak test. Legal wording, the confidence figure, the name, sensitivity steps, pricing and password reset stay open and do not block Phase 2.
- 2026-11-07: Lewis's ElevenLabs plan is Creator. Whether it includes Scribe realtime is checked against the live docs before the relay is written. Lewis added both API keys to `.env` himself.
- 2026-11-08: the stable-partial tail rule counts estimated tokens rather than whole words (about 4 words for Scribe's 5 tokens), keeping the two-partials rule. This targets about 2.9 s, to be measured across many sentences in task 7. The revision risk is tracked by the changed-quote log.
- 2026-11-08: the builder may run an unmuted test browser whose audio goes to no output device (AudioContext sinkId none, autoplay blocked, capture started before playback), so real YouTube audio can be captured. It must first pass a -80 dBFS tone probe on a local page with no audio-device claim and non-zero captured peaks. The pmset watchdog stays on and kills the browser at any claim. This is the only exception to the no-sound rule. Bypassing YouTube's automation checks is not allowed: if playback is blocked, stop and report.
- 2026-11-11: Lewis muted his Mac and pre-approved the single attended 40 s run, to start automatically once P2-07a passes. The harness's own mute gate remains the check. He asked not to be contacted until the 10-minute test.
- 2026-11-11: YouTube stops playback after about 40 s in the automated test browser. We do not work around it (no headed-mode switch, user-agent change, stealth or reload stitching). The 10-minute soak (task 8) runs in Lewis's own Chrome with his Mac muted: he clicks Bluff on a live YouTube stream, waits 10 minutes, and clicks again, while the proxy logs every timing. The P2-06 and P2-07 live check is one attended automated run of about 40 s.
- 2026-11-11: a second unmuted run at about 20:30 on 2026-11-08 was killed 0.2 s after capture started and real audio flowed. Chrome reports "Playing audio" for captured audio, so the pmset watchdog cannot prove an unmuted run silent. Lewis does not remember hearing anything. Lewis chose attended live runs: everything that can be is automated and silent, and for live YouTube runs the orchestrator asks him to mute his Mac. The harness refuses to start unless macOS reports output muted, and kills the browser if that changes. Lewis does not click anything.
- 2026-11-08: at about 20:25 an approved unmuted run played about 1 s of YouTube audio through Lewis's speakers (he heard it). Clicking YouTube's in-page consent "Reject all" lifted the autoplay block before capture started, and the watchdog killed the browser. Lewis chose to continue automating: every media element stays muted and paused under an init script until capture is confirmed running, proved first on a local page that reproduces the consent-click failure with a -80 dBFS tone. Lewis keeps his Mac muted during automated real-audio runs.
- 2026-11-08: real YouTube test runs are automated in the builder's muted test browser (fresh profile, no sign-in, non-essential cookies rejected, stop on any CAPTCHA, bot check or sign-in wall), including the latency and 10-minute soak runs. Lewis is no longer needed to click through test runs. He still reviews results at the Phase 2 gate.
- 2026-11-08: to keep flags within 3 s during continuous speech, the analyser also reads stable sentences from Scribe's partial transcripts, not only committed text, and the VAD silence threshold is lowered to about 0.8 s (option A with C). Manual commits (option B) were rejected because of Scribe's documented accuracy and throttling warnings. Flags whose quote later disappears from the transcript need a defined handling rule.
- 2026-11-08: the analyser's fallacy definitions are grounded in recognised literature (for example the Stanford and Internet Encyclopedias of Philosophy and standard logic textbooks). They are kept in `docs/FALLACIES.md` with sources and non-fallacious lookalikes, the prompt is built from that file, and contested definitions take the more conservative reading.
- 2026-11-07: mockups use "Bluff" as a working name, as text only with no logo. Lewis owns the final name and any trademark and domain checks.
