# P4-20: skill-building, "spot it first" and your own patterns (design note)

Task P4-20 in docs/PHASE4_PLAN.md (product track, direction 3 in DECISIONS.md, 2026-11-17). This note is the
plan; nothing is built yet. Decisions for Lewis are marked **Lewis**.

## The aim

Bluff should make people better at noticing weak steps themselves, not more reliant on it. Two parts:

- **Spot it first:** while listening, the person marks a moment when they think a step was weak. When Bluff's
  own note arrives, the two are put side by side.
- **Your patterns:** over time, which kinds of weak step the person tends to notice and which they tend to
  miss, kept on their own device only.

## A change from the plan's wording

The plan says the player "can mark the words they think are weak" before a flag shows. The extension never
receives the live transcript: the API sends only flags (and keeps transcript text out of its logs). Showing
the live words would need a new stream of transcript text to the browser, more data in flight, and a busier
panel. So this note proposes marking a **moment**, not words:

- **"I heard one"**: a large button in the side panel, pressed when the person hears a step that may be
  weak. Optionally, they then pick which kind (or "not sure").
- **After listening**, in "Let's break it down", each of Bluff's notes shows whether the person marked that
  moment first, and their own marks that Bluff did not flag are listed too.

**Lewis:** accept marking moments (recommended), or ask for a live transcript in the panel, with its privacy
and cost review, as a separate task.

## Spot it first, in detail

- **Pressing:** the panel's button, and an optional keyboard shortcut (below). Each press records the wall
  time, and the kind if one is picked within 10 seconds. A press is never sent anywhere.
- **Matching a press to a flag:** a press counts towards a flag if it falls between 5 seconds before the
  flagged words began and the moment the flag arrived (flags arrive some seconds after the words; the
  analyser's interval and the flag times in proxy/flag-times.js give both ends). The earliest press in that
  window is the match.
  - **Spotted first:** the press matched, before the flag arrived. If the person picked a kind, the panel says
    whether it is the same kind Bluff noted.
  - **Bluff noted one you didn't mark:** a flag with no press in its window.
  - **You marked one Bluff didn't flag:** a press with no flag within 30 seconds after it.
  - A flag the analyser withdraws (a retract) withdraws its match too.
- **The wording never scores the person against Bluff as if Bluff were right.** Bluff can miss steps and can
  flag one that is not weak. The lines are side by side, not a mark out of ten:
  - "You and Bluff both noticed this moment."
  - "Bluff noted a possible straw man here. You didn't mark it."
  - "You marked 14:32. Bluff didn't flag it. Bluff can miss things too: listen again if you like."
  A test keeps verdict and score words ("right", "wrong", "correct", "score", "points", "fail") out of every
  line the game shows.
- **No streaks, badges or points** (**Lewis**: none, recommended; or a gentle count such as "You marked 3 of
  Bluff's 5 notes first").

## Your patterns

- **What is kept:** counts only, per kind of fallacy and per week: notes Bluff made, those the person marked
  first, those they marked with the same kind, and their marks Bluff did not flag. No quotes, no notes, no
  page addresses or titles, no times of day.
- **Where:** `chrome.storage.local` on this computer only. Not `storage.sync`, never sent to the API, never in
  a moment card. Uninstalling the extension removes it.
- **How long:** rolling 12 weeks, then the oldest week is dropped (**Lewis**: 12 weeks, recommended; or until
  cleared).
- **Shown:** a "Your patterns" view in the side panel, reached from the footer: for each kind with enough
  notes (at least 3), a plain line such as "Possible straw man: you marked 4 of 6 first." Kinds with fewer
  notes say "Not enough yet." No charts needed; the counts are text, so a screen reader reads the same thing.
- **Clear:** one button, "Clear my patterns", with a confirmation step; it empties the store at once.
- **Off switch:** patterns can be turned off; then nothing is kept and the view says so.

## Keyboard and access

- The button is a native button, reachable by Tab, with a visible label and at least 44 px.
- **A keyboard shortcut** (for example Alt+Shift+B) needs a `commands` entry in the manifest. That is a
  manifest change (not a permission, and no install warning), so the builder stops and reports before making
  it, as the standing rule says. **Lewis:** add the shortcut (recommended), or panel button only.
- The kind picker after a press is a short list of buttons, dismissed by Esc, and never needs motion.
- Pressing gives quiet feedback: the button reads "Marked at 12:04" for two seconds, announced politely.

## Privacy

Presses and patterns never leave the device. The privacy page gains a Draft block first: what is kept, where,
for how long, and how to clear it. The game makes no model call and sends nothing extra, so it costs nothing to
run and changes no processor.

## Tasks

1. **P4-20a: marking moments and matching them.** The panel button and kind picker, the press store for the
   session (in memory), and the matching above, with the withdrawn-flag case. **Check:** unit tests of the
   matching windows (before, inside and after; several presses; a retract), the wording test, keyboard tests
   in the panel harness, and reduced-motion parity.
2. **P4-20b: the after-listening comparison** in "Let's break it down". **Check:** a session with matched,
   missed and extra marks shows each line once, in time order, by keyboard.
3. **P4-20c: your patterns.** The counts store, the 12-week roll, the view, Clear and the off switch.
   **Check:** a storage test that only the allowed keys and numbers are written; a test that no message the
   extension sends (listening, review or card) carries pattern data; the roll and Clear; keyboard tests.
4. **P4-20d: the shortcut** (if Lewis agrees): the `commands` entry, after a stop-and-report on the manifest
   change. **Check:** the extension package check and a manifest test.
5. **P4-20e: wording and privacy.** The game's lines and the privacy Draft to Lewis. **Check:** his sign-off
   recorded in DECISIONS.md; the feature stays behind a setting until then, as sharing does.

## Decisions for Lewis

1. Mark moments, not words (recommended), or a live transcript as a separate reviewed task.
2. No points, streaks or badges (recommended), or a gentle count.
3. Patterns kept for 12 weeks (recommended), or until cleared.
4. A keyboard shortcut through the manifest's `commands` (recommended), or the panel button only.

## Cost

Nothing per use: no model call, no server storage, no new processor. Build time about three to four days.

## Status (2026-11-17)

P4-20a, b, c and e are built behind `spotItFirst` (off), with the recommended defaults: marking moments, no
points or badges, 12 weeks. P4-20d (the keyboard shortcut) waits for Lewis's decision; the manifest is unchanged.
