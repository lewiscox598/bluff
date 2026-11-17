# Bluff prototype (direction A, Manuscript)

Task P4-03. A design prototype of one page, not the site. Plain HTML, CSS and JS, using `../tokens.css`. No dependency.

To serve it on this Mac only:

```
cd ~/Desktop/bluff/design && python3 -m http.server 8765 --bind 127.0.0.1
```

Then open this address in Chrome:

```
http://127.0.0.1:8765/prototype/
```

Stop the server with Ctrl+C.

The scroll-driven demo needs a browser with CSS scroll-driven animations (Chrome or Edge 115 and later). With reduced motion switched on, or in another browser, the demo shows every step still, with its caption.

`frames/` holds a frame sequence of the scroll demo. It was taken in the silent harness by `site/scripts/prototype-frames.js` and is only for reviewing.

## Deliberate overrides of docs/DESIGN_RULES.md

Each is boldness on purpose, at Lewis's request (P4-03), with its guard.

1. **A drawn laptop and phone frame** (Hallmark lists device frames as a reflex). The product needs a browser with a tab and a side panel to make sense, and the frame changes to a phone below 600 px. The real build's captures replace the drawn panel in P4-04.
2. **Rebuilt product UI in the DOM**, rather than a capture. It is needed so the scroll can drive each step. Every element copies the built panel's wording and states.
3. **More than five type sizes.** The editorial scale adds a giant display size (up to 10.5rem) for the hero quote and the price. Running text still uses the token sizes.
4. **Serif at display size.** The giant quote is the speaker's words, so it is in italic, which keeps the rule that italic serif means speech. The price is the one roman serif display, set as a figure.
5. **Ink-drawing motion longer than 300 ms** (900 ms, `--ink-draw`). It is used only for a mark drawing itself, once, never for interface state, and it is off with reduced motion. Interface state changes use 260 ms.
6. **Paper grain overlay.** A faint SVG noise texture, which Hallmark lists among grain filters. It sits below the contrast floors (measured), never intercepts the pointer, and is lighter in dark mode.
7. **A tinted shadow on the deck's cards.** A real offset and blur, used only where cards stack.
8. **The hand-drawn underlines are revealed with clip-path**, not stroke-dashoffset as first asked. This keeps the rule of animating only transform, opacity and clip-path, with the same look.

## Animated hero (P4-04, P4-05)

No parameter: the combined hero. The waveform resolves into the first quote once, then the debates rotate. `?hero=2` sound to words and `?hero=3` rotating debates stay for comparison; `?hero=0` is the still hero. hero.js loops three invented quotes. The Pause button stops everything (WCAG 2.2.2); hover or focus on the quote or note holds a whole quote but never freezes a reveal; the tallest quote's height is reserved (measured again once fonts load); reduced motion keeps the still quote. CSS and JS links carry `?v=` for cache-busting: bump it on each change. Frame strips: frames/hero-*-strip.png.
