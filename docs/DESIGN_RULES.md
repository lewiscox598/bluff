# Bluff design rules

The rules every Bluff page, panel and mockup follows (task P4-02), distilled from five public design references (see Attribution) and fitted to Bluff's identity in `docs/DESIGN.md`. They are written in our own words; nothing here is a copy of a source's text beyond a few short phrases. They are checked by the 12-point checklist at the end. A rule may be broken only where the override is written down in "Bluff's overrides", with its reason.

## 1. Identity first

- The page must be recognisable as Bluff with the logo removed. The marked words and the margin note do that, not the palette.
- Ask of every composition: could an unrelated product use it unchanged? If yes, it is not finished.
- Avoid the stock page shape: a centred hero, three feature tiles, a call to action, then a footer.
- Avoid the known machine defaults:
  - cream paper with a thin serif and an italic accent as the whole idea;
  - gradients or gradient text;
  - glows, blobs and glass;
  - emoji or Unicode glyphs as icons;
  - icons in coloured tiles;
  - a card inside a card;
  - coloured side stripes thicker than 1px;
  - eyebrow labels above headings;
  - small tracked capitals;
  - section numbers that carry no meaning;
  - invented metrics, testimonials or logo walls.
- One idea per screen, and one primary action per view. Do not put a stock second action beside it ("Learn more").

## 2. Type

- At most five font sizes on a page, and three weights in running use.
- Running text holds 45 to 75 characters a line. Headings use `text-wrap: balance`, and short paragraphs `text-wrap: pretty`.
- Leave more space above a heading than below it.
- Serif italic is only for the speaker's words. Never italicise, colour or underline one word of a heading for effect.
- No text under 12px, and leading at least 1.3.
- Use curly quotes, a single ellipsis character, and non-breaking spaces between numbers and units.
- Use tabular figures for times, counts, prices and anything compared.

## 3. Colour

- All colour comes from tokens; there are no literals in components, and no pure black or white outside tokens.
- Ochre (the annotation token) is the only accent. It is used only for marks, leaders, focus and the listening state, and covers a small share of any screen.
- There are no verdict colours. Status is never shown by colour alone: lower confidence uses words, a dashed rule and a hollow marker.
- Grey text never sits on a tinted surface where its contrast drops. Check it.
- Contrast: 4.5:1 for text, 3:1 for large text, controls, field edges and focus rings. Hover, focus and active states have more contrast than rest.
- Dark mode sets `color-scheme: dark` and its own token values. It is not an inversion.

## 4. Layout and spacing

- Use spacing tokens only. Align every edge deliberately: the two-column annotated-text grid, its baselines and its edges.
- Vary the gaps between sections by their weight; do not repeat one gap everywhere.
- Text never sits cramped against the edge of a filled box.
- Nothing scrolls sideways at any width from 320 to 1920, and nothing is set in `100vw`. Flex children that hold text get `min-width: 0`.
- Design the empty, sparse, dense, long-content and error states, not just the ideal one.
- Show real product UI (captured from the build) and real or clearly invented speech. Never stock art, drawn devices, fake browser chrome or decorative grids.

## 5. Interaction and accessibility

- Every control is reachable by keyboard, with a visible focus ring that never fades in and is never hidden.
- Targets are at least 44 by 44 px on touch and 24 px at the least anywhere; small icons get a larger hit area. Controls do not wrap their label at any width.
- Use real links for navigation, and buttons for actions. Destructive actions need a confirmation or an undo.
- Inputs are at least 16px on phones. Never block paste or zoom.
- Errors are inline next to the field, say what went wrong and how to fix it, and take the focus on submit.
- Decorative SVG is `aria-hidden`. Icon-only controls have a label. Headings do not skip levels.
- The document has its language, a title and a description. Themed surfaces include the text selection and scrollbars.

## 6. Motion

- Animate only to explain a change: a note arriving, a panel opening. Keyboard-driven and very frequent actions are not animated.
- Animate only `transform` and `opacity`. Never use `transition: all`, and never animate layout properties.
- Use ease-out for entering and leaving, and ease-in-out for moving on screen. Never use ease-in for UI, and never bounce or overshoot.
- Keep UI motion under 300 ms, with exit faster than entry. Do not start from `scale(0)`: start at about 0.95 with opacity 0.
- Use transitions, which can be interrupted, for anything the user can trigger repeatedly.
- With reduced motion, remove movement but keep opacity and colour changes, so state is still visible.
- Gate hover effects to devices that can hover. Use a press scale of about 0.97.
- Nothing rotates or plays by itself without a pause; any autoplaying video is muted.

## 7. Surfaces and detail

- Radius: a child's radius is no larger than its parent's and is concentric with it (outer equals inner plus padding). Bluff keeps radii at 14px or less.
- Hierarchy comes from columns, type and 1px rules. Use a shadow only where a surface floats over unknown content (the B and its note over video), and then with a real offset and blur. No hairline border under a wide soft shadow.
- Use one icon set and one stroke weight per surface, matching the text weight, drawn in `currentColor`.
- Optical alignment: nudge by a pixel where the eye disagrees with the geometry, for example in a button with an icon.

## Bluff's overrides

Each of these breaks a rule above or in a source on purpose.

1. **The palette.** Warm paper, warm ink and a serif are Lewis's choice; one source lists "cream paper and serif" as a machine default. *Guard:* the identity comes from the marked words and the margin note (rule 1). The serif appears only on quotations, and a page that shows neither marked words nor a note must justify itself.
2. **Marked words in a quotation.** Hallmark flags one marked word in a heading; Bluff marks spans of the speaker's words. *Guard:* the marking is the product, it appears only inside quotations (never in headings), and it is a 2px rule, not a highlighter band.
3. **The middle dot in metadata.** The built panel shows "Fairly sure · 86%", and one source bans middle-dot separators. *Decision for Lewis:* keep it in compact panel metadata, or change the panel to separate lines. Until he decides, it is allowed only inside one metadata line, never in headings, navigation or marketing copy.
4. **The listening dot.** One source counts decorative status dots as a tell. Bluff's dot shows real state (listening or not), changes with it, and has a text label beside it, so it stays.

The site's brand (task P4-06, from the approved prototype in design/prototype/) adds these, each with its guard:

5. **A drawn laptop and phone frame**, though device frames are a listed reflex. The product needs a tab and a side panel to make sense; the frame becomes a phone below 600 px.
6. **Product UI rebuilt in the DOM**, not a capture, so the scroll can drive each step. Every element copies the built panel's wording and states.
7. **More than five type sizes.** The editorial scale adds a giant display size for the hero quote and display sizes for section heads. Running text keeps the token sizes.
8. **Serif at display size, and upright serif as an accent.** The giant quote is speech, so it is italic. Upright serif marks a few editorial accents only: the price, the demo's step words, one section head and the step numbers. Italic serif stays reserved for speakers' words.
9. **Ink motion longer than 300 ms** (`--duration-ink-draw`, 900 ms, with `--ease-ink`). Only for a mark drawing itself or a note inking in, never for interface state (260 ms), and off with reduced motion. The hero's wipes and reveals stay under a second each and stop with its Pause button.
10. **A paper grain overlay**: faint SVG noise, below the contrast floors (measured), never in the pointer's way, lighter in dark mode.
11. **A tinted shadow on stacked cards** (the deck), and nowhere else.
12. **Hand-drawn underlines revealed with clip-path**, not stroke-dashoffset, so motion stays to transform, opacity and clip-path.
13. **44 px targets on the site** (`--site-target` in site/app/site.css), above the 24 px token the extension keeps. Links inside running text are exempt, as WCAG allows.

## The 12-point checklist

Run it on screenshots of every page or mockup at 1440, 768 and 390 px, in light and dark.

| # | Check | How |
|---|---|---|
| 1 | Recognisable as Bluff with the logo removed | Cover the logo; the marked words and the margin note must still say "Bluff" |
| 2 | No centred hero of headline, subhead and two buttons; no gradients, emoji or icon tiles | By eye, plus a search of the CSS |
| 3 | Deliberate type: 45 to 75 characters a line, at most 5 sizes, serif italic only for speakers' words | Measured in the page |
| 4 | Ochre the only accent, no verdict colours, no one-coloured-word headline | By eye and token search |
| 5 | No eyebrow labels everywhere, tracked capitals, nested cards, or grey text on a tint | By eye, plus measured contrast |
| 6 | Spacing from tokens only, edges aligned | CSS search, by eye |
| 7 | Real UI as content, not stock art | By eye |
| 8 | Contrast 4.5:1 for text and 3:1 for controls; keyboard; reduced motion | Measured, keyboard pass |
| 9 | No horizontal scroll at 390; targets at least 44 px | Measured |
| 10 | Motion ease-out and under 300 ms | CSS review |
| 11 | Every rule above passes, or its override is written down here | This file |
| 12 | A fresh-eyes reviewer would not call it generic SaaS | A reviewer who has not seen the build's reasoning |

## Attribution

These rules were distilled, in our own words, from the following repositories, read on 2026-11-17. Their licences allow reuse with notice; any short phrases quoted remain their authors'.

- **google-labs-code/design.md:** the DESIGN.md format used by `docs/DESIGN.md`. Apache License 2.0 (the LICENSE file names no copyright holder). https://github.com/google-labs-code/design.md
- **vercel-labs/web-interface-guidelines:** interaction, accessibility, layout, content and animation rules. MIT License, Copyright (c) 2025 Vercel Labs. https://github.com/vercel-labs/web-interface-guidelines
- **emilkowalski/skills:** motion and interface craft (durations, easing, when not to animate, reduced motion, touch). MIT License, Copyright (c) 2026 Emil Kowalski. https://github.com/emilkowalski/skills
- **jakubkrehel/make-interfaces-feel-better:** typography, surfaces, radius, icons and feel review. MIT License, Copyright (c) 2026 Jakub Krehel. https://github.com/jakubkrehel/make-interfaces-feel-better
- **pbakaus/impeccable:** critique and audit criteria, and its list of reflexes to refuse (as text; the tool is not used). Apache License 2.0, Copyright 2025 Paul Bakaus. https://github.com/pbakaus/impeccable
- **Nutlope/hallmark:** its list of machine-made design tells. MIT License, Copyright (c) 2026 Hallmark contributors. https://github.com/Nutlope/hallmark
