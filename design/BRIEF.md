# Design brief

## Visual direction

The product should feel like an editor's note in a margin, not a referee's call. Pages use warm paper tones, or warm ink in dark mode. The speaker's words appear in italic serif and our reasoning in plain sans, so the two never blur. There is one ochre accent and no red-and-green verdict colours. Each flag begins "Possible" and gives a reason, because it is a suggestion, not a ruling on the speaker. "Bluff" is a working name, and draft wording, prices and caps are marked with `data-draft` in the mockup source.

## What the research changed

We studied 11 products. Grammarly showed the value of a small card tied to exact words. PolitiFact and Full Fact showed how far a fixed vocabulary and a short reason can go, though PolitiFact's playful meter would undercut our tone. Otter's plain statement of what it captures shaped the listening screen. Plausible's short answers at the point of decision shaped sign-up, and Stripe's portal is why the account page stays brief and hands off to it. The screenshots are internal reference only, and the design copies none of them.

## Accessibility

Contrast is measured as a ratio between foreground and background, where higher is easier to see. We set at least 4.5:1 for text and 3:1 for controls and focus outlines. Measured in Chrome across all eight screens in both themes, the lowest text ratios are 6.67:1 in light and 7.97:1 in dark, and the lowest focus outlines are 5.76:1 and 8.09:1.

In browser tests, the Tab key reached every control with a visible focus outline. Settings is the one difference: each radio group takes one Tab stop, and arrow keys move within it. Colour is never the only signal, so lower confidence is shown by words, a dashed rule and a hollow marker. For visitors who ask their system for reduced motion, animation stops and the callout's time-out bar is hidden.

## Keeping clear of the video controls

Callouts stack from the top right of the player, oldest first, so nothing moves when a new one arrives. The stack stops 72 pixels above the bottom of the player. This gap is the `--callout-clearance` setting. On our 720-pixel-tall mock player, three callouts left 129 pixels above the control bar.

Three callouts do not always fit. With the longest allowed text, three need a player at least 667 pixels tall. That gives three at 1280 by 720, two at 854 by 480 and one at 640 by 360. These limits are calculated from measured callout heights, not rendered at those sizes.

You decided that Bluff shows as many callouts as fit, up to three, and removes the oldest early, so on small players a flag may show for under 8 seconds. You also decided that the 8-second timer pauses while a callout is hovered or has keyboard focus. Both are built in Phase 2, so the mockups do not show them working.

## Not yet tested

- No real video player has been measured, so the 72-pixel gap is an assumption until Phase 2. Fullscreen behaviour and real captions are also untested.
- Live extension states for other products were seen only in vendor images, so interaction and timing were not observed.
- The callout border does not reach 3:1 on mid-grey video. It reaches 3.67:1 on white and 5.72:1 on black, but about 1.9:1 on light grey. Text contrast is unaffected, because the card is opaque.
- Serif rendering on Windows is unchecked.

## Sign-in confirmation

Chrome's documentation says the sign-in window closes when sign-in returns to the extension, so the site's confirmation page would not be seen at the end of that flow (https://developer.chrome.com/docs/extensions/reference/api/identity). The page exists as requested, and where the confirmation should live is a choice for `docs/PHASE3_PLAN.md`.
