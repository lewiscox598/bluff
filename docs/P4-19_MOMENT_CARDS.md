# P4-19: moment cards and the after-debate summary (design note)

Task P4-19 in docs/PHASE4_PLAN.md (product track, direction 2 in DECISIONS.md, 2026-11-17). This note is the
plan; nothing is built yet. Decisions for Lewis are marked **Lewis**.

## What it is

- **A moment card:** one flag, made shareable. It holds the speaker's exact words, the possible fallacy, the
  note's plain reason, the "Fairly sure" or "Less sure" label, the moment in the video, and a fixed footer.
  It comes as an image (PNG) and as plain text with a link to that moment.
- **The after-debate summary:** every visible flag of a session, in time order, with the overall note that
  "Let's break it down" already writes. It comes as plain text and as one tall image.

Both are made in the side panel, on the device, from what the panel already holds. Nothing new is sent to the
API, nothing is stored on a server, and no model is called, so they cost nothing to run.

## Where they appear

- **Panel, an opened flag (state h):** a "Share this moment" button under the explanation. It opens a small
  menu: Copy text, Copy image, Save image.
- **Panel, the breakdown (state i):** a "Share the summary" button under the overall note, with the same three
  choices.
- **The on-page B:** no sharing in the B for now. It lives inside other sites' pages, and a share control there
  is easy to press by mistake. The B can say "Share from the side panel".

## What a card says, and how (defamation-safe wording)

The wording rules are the product's own, made stricter, because a card travels without Bluff around it.

1. **The speaker's exact words**, in quotation marks, as transcribed. A card never paraphrases. A transcript
   cannot show the speaker's own correction, so the card's footer says the words may be misheard.
2. **"Possible"** before every fallacy name, and the confidence label beside it. A test checks that every card
   and summary says "possible".
3. **No speaker name from Bluff.** Bluff does not know who spoke and never guesses. The card can show the
   page's own title (**Lewis**: show the title, or the site's name only, or nothing). A title can name a
   person; showing only the site is the safest.
4. **No verdict words**, by the same wording check as P4-18 (review.js `fairWording`). The plain reason and
   the fair version are model text and pass that check before they reach a card.
5. **The fair version and the question go on the card**, if Lewis agrees (**Lewis**). They show the other side
   at its strongest, which makes a card fairer and harder to use as a one-sided attack.
6. **A fixed footer** on every card and summary: "Bluff suggests; it does not judge. A possible fallacy, not a
   ruling on who is right. Words are transcribed automatically and may be misheard."
7. **The moment, not a clip.** A card links to the video at that second; it carries no audio or video.

**Lewis and a solicitor** review this wording, and the summary's, before release. Until then the share
buttons are behind a setting that is off, and the privacy page carries a Draft block for shared cards.

## The link to the moment

Built from the tab's address, which the panel has while it holds the session (background.js `state` gives
`tab.url`):

- **YouTube** (`youtube.com/watch`, `youtu.be`): the address with `t=<seconds>s`, the flag's video start.
- **Any other page:** the page's address unchanged, and "at 12:04" in the text. Media fragments (`#t=`) are not
  reliable across players, so they are not used.
- Only `https:` addresses become links. Anything else gives the text "at 12:04" without a link.
- The link never carries the quote or the note: nothing in a URL that a server could log.

## How it is built

- **Text:** a template filled from the flag, copied with `navigator.clipboard.writeText` on the button press.
- **Image:** drawn on a `<canvas>` in the panel (fonts from the extension, the brand's paper, ink and ochre),
  exported with `canvas.toBlob`, then copied as a `ClipboardItem` or saved through an `<a download>` with a
  blob address. Text is drawn as text, never parsed as HTML.
- **No new permission.** Clipboard writes from the panel after a press, and an `<a download>` save, need no
  manifest change in the spike's expectation. If either turns out to need `clipboardWrite` or `downloads`, the
  builder stops and reports before any manifest change (standing rule).
- **Reduced motion and keyboard:** the menu is a native button and list, reachable by keyboard, with no motion
  needed.

## Privacy

- A card is made only when the person presses a share button, and goes only where they paste or save it.
- Bluff keeps nothing: the image and text are made in the panel's memory and dropped when the panel closes.
- The privacy page gains a short section (a Draft block first): what a shared card contains (quote, note,
  page title or site, link), that sharing is the person's choice, and that Bluff does not see where it goes.

## Spike results (P4-19a, 2026-11-17)

Run in the silent harness: a throwaway extension with exactly Bluff's permissions (tabCapture, offscreen,
activeTab, scripting, identity, storage, sidePanel; no clipboardWrite, no downloads), loaded in Chrome for
Testing (headless), with its page opened at its chrome-extension:// address.

- **Saving:** an `<a download>` to a blob address saved the PNG with no `downloads` permission. Confirmed.
- **Clipboard:** the extension page reports `clipboard-write` as `granted` with no `clipboardWrite` permission,
  so a copy after a press needs no manifest change. The write itself was not run there, so the browser could
  not touch the Mac's clipboard (its change count stayed the same); one press in real Chrome confirms it.
- **On an ordinary web page** in the headless shell the write was refused (`NotAllowedError`), as expected for
  an unfocused page. So the panel keeps a fallback: if a copy is refused, the text is shown selected in a box
  for the person to copy, and the image can still be saved.
- **No manifest change** is needed for P4-19b or P4-19c.

## Tasks

1. **P4-19a: the spike (half a day).** Clipboard text and image, and the blob save, from the panel, in
   Chrome on macOS and Windows, with no new permission. **Check:** a short note of what worked.
2. **P4-19b: moment cards.** The menu, the text and image templates, the link builder, the wording check
   applied, behind `shareCards` off by default. **Check:** unit tests for the link builder (YouTube forms,
   other pages, non-https), a test that every card says "possible" and carries the footer, a text-not-HTML
   test with a quote holding markup, keyboard tests of the menu in the panel harness, and image snapshots
   light and dark at 1x and 2x.
3. **P4-19c: the after-debate summary.** The same, for the breakdown, time-ordered, with the overall note.
   **Check:** as above, plus a long session (30 flags) that still fits one image or splits cleanly.
4. **P4-19d: wording and legal review.** The card and summary wording, and the privacy section, to Lewis and a
   solicitor. **Check:** their sign-off recorded in DECISIONS.md; only then is `shareCards` switched on.

## Decisions for Lewis

1. The page title on cards: the title, the site's name only (recommended), or nothing.
2. The fair version and the question on cards: yes (recommended) or no.
3. Formats: text and image (recommended), or text only to start.
4. A solicitor for the wording review: who, and when.

## Cost

Nothing per use: no model call, no server storage. Build time about three to four days after the spike.
