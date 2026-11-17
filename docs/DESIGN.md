---
version: alpha
name: Bluff
description: >-
  Bluff marks possible logical fallacies in speech as it plays. Its identity is an editor's margin note
  on the speaker's exact words: the words are marked where they were spoken, and a short note beside
  them says what might be wrong and why. Tokens are fixed by design/tokens.css (light value first; the
  -dark tokens are the dark theme's values). This file restates them; tokens.css stays the source.
colors:
  primary: "#1f1c17"
  primary-dark: "#f5f2ea"
  on-primary: "#fffdf9"
  on-primary-dark: "#1f1d19"
  primary-hover: "#3d382f"
  primary-hover-dark: "#d8d4c9"
  surface: "#f7f5f0"
  surface-dark: "#141311"
  surface-raised: "#fffdf9"
  surface-raised-dark: "#1f1d19"
  on-surface: "#1f1c17"
  on-surface-dark: "#f5f2ea"
  muted: "#efece4"
  muted-dark: "#2c2925"
  on-muted: "#5c564c"
  on-muted-dark: "#b8b2a5"
  border: "#e2ded4"
  border-dark: "#38342d"
  control-edge: "#7d786d"
  control-edge-dark: "#8f8a7e"
  annotation: "#9a5508"
  annotation-dark: "#e8a93c"
  annotation-track: "#efece4"
  annotation-track-dark: "#38342d"
  focus-ring: "#8a4b08"
  focus-ring-dark: "#f2b84b"
  error: "#b3261e"
  error-dark: "#f2877c"
typography:
  display:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: 48px
    fontWeight: 600
    lineHeight: 1.25
  heading:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
  speaker-words:
    fontFamily: "ui-serif, New York, Georgia, Times New Roman, serif"
    fontSize: 20px
    fontWeight: 400
    lineHeight: 1.6
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.45
  note:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.45
  small:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.45
rounded:
  sm: 6px
  md: 8px
  lg: 10px
  xl: 14px
  full: 9999px
spacing:
  "1": 4px
  "2": 8px
  "3": 12px
  "4": 16px
  "5": 20px
  "6": 24px
  "8": 32px
  "10": 40px
  "12": 48px
  "16": 64px
  "24": 96px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.note}"
    rounded: "{rounded.md}"
    height: 44px
  note:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.on-surface}"
    typography: "{typography.note}"
    rounded: "{rounded.md}"
    padding: 16px
---

# Bluff design

## Overview

Bluff is a second reader of an argument, heard live. The user is watching a debate, an interview or a lecture, and Bluff notices when a step in the reasoning may be weak: a straw man, a false dilemma, an attack on the person. It says so quietly, beside the exact words, with one plain reason, and leaves the judgement to the user. It suggests; it never rules on the speaker.

**The concept carries the identity, not the palette.** The warm paper and ink colours, the system sans and the serif for quotations are Lewis's choice and stay. The scan of design references (DESIGN_RULES.md) found that "cream page, thin serif, italic accent, pill buttons" is a common machine default. So Bluff must be recognisable by what only Bluff does:
1. **The speaker's exact words, marked where they were spoken.** A mark under the words, not a highlight over them, the way an editor marks a manuscript.
2. **A margin note.** It sits beside the marked words, joined to them by a thin leader. It holds the kind of fallacy ("Possible straw man"), one plain reason, and how sure Bluff is in words.
3. **Time.** Every note belongs to a moment in the audio and can take the user back to it.

Tone: calm, exact, a little dry. Never alarming, never triumphant, never playful about people being wrong. Audience: curious adults who watch a lot of argument and want to think more clearly, not to win.

## Colors

One neutral family (warm paper and warm ink) and **one accent, the annotation ochre**. Ochre is used only for marks and leaders, the focus ring and the listening dot: the things that point at words. It is never used for text blocks, fills behind text, buttons or decoration. There are no verdict colours: no red for "wrong", no green for "fine". The error colour is only for system errors (a failed sign-in), never for flags.

Every colour comes from tokens.css; there are no literals in components. Dark mode is not an inversion. It is warm ink with the same roles, and each token has its own dark value.

## Typography

- **Sans** (the system face) carries Bluff's own voice: headings, notes, controls.
- **Serif italic is reserved for the speaker's words**, and only for them. It is never for a heading, a slogan or an accented word, so on any page the serif means "someone said this".

Five sizes at most on a page (48, 24, 20, 16 and 14 or 12). Running text keeps a measure of 45 to 75 characters (`--site-measure` is 62ch). Headings use `text-wrap: balance`, and paragraphs `text-wrap: pretty`. Numbers that change or compare (times, counts, prices) use tabular figures. Quotes are curly, and an ellipsis is one character.

## Layout

The page is laid out like an annotated text: a main column for the words, and a narrower margin column for notes. On a phone, the margin folds under the words it belongs to. Spacing uses the tokens' scale only (4 to 96 px). Edges align to the two columns, and sections are separated by space that varies with their weight, not by an identical gap. Content is real product UI and real (or invented, unattributed) speech, never stock art. Nothing scrolls sideways at 390 px.

## Elevation & Depth

Mostly flat. Hierarchy comes from the two columns, from type and from rules (1px borders), not from shadows. The one raised surface is the on-page B and its note over a video, which needs separation from unknown pixels. It uses the callout shadow token.

## Shapes

Small, quiet radii: 6 to 10 px for notes, cards and buttons, and 14 px at most. Full rounding is only for the B and the listening dot. Buttons are rectangles with a small radius, not pills. The leader from a mark to its note is a 1px rule. Marks under words are 2px at most.

## Components

- **Marked words:** the speaker's words in serif italic, the flagged span underlined by a 2px ochre rule set a little below the baseline, with the text colour unchanged.
- **Margin note:**
  - the kind of fallacy, starting "Possible", in sans semibold;
  - one plain reason;
  - how sure Bluff is in words ("Fairly sure" or "Less sure") with the percentage;
  - the time, in tabular figures.
- **Leader:** a 1px ochre rule from the mark to its note.
- **The B:** a round mark over the video, showing the count of unseen notes. It opens the latest note.
- **Primary button:** ink fill, paper text, 44 px tall, a small radius. One primary action per view.
- **Side panel:** the same notes, newest first, each with its time and Jump.

## Do's and Don'ts

- Do let every screen show the marked words and their note: that is the product.
- Do use ochre only to point at words.
- Do keep the serif for quotations only.
- Do write in plain British English, with "Possible" before every fallacy name.
- Don't use eyebrow labels, tracked capitals, or gradients, glows, emoji or icon tiles.
- Don't use a centred hero with a headline, a subhead and two buttons.
- Don't colour, italicise or underline one word of a heading for effect.
- Don't nest cards, or use coloured side stripes thicker than 1px.
- Don't show a verdict, a score out of ten, or red and green.
