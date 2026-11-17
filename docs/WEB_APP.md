# The web app (design notes and the capture spike)

Tasks P4-08 to P4-11 in docs/PHASE4_PLAN.md ("Web app"). This file records what was decided while building it.

## P4-08: sharing a tab's audio (the spike)

`site/lib/capture.js` asks for a tab with its sound through `getDisplayMedia`, from a click only:

- the picker favours tabs (`displaySurface: 'browser'`), leaves out this page (`selfBrowserSurface:
  'exclude'`), whole screens (`monitorTypeSurfaces: 'exclude'`) and system audio (`systemAudio: 'exclude'`);
- `CaptureController.setFocusBehavior('no-focus-change')` is called straight after the share (it must be
  within a second), so the shared tab does not take the focus;
- a share that is not a tab, or has no sound, is stopped at once with plain guidance (tick "Also share tab
  audio"); the video track is stopped as soon as the share is accepted, since Bluff needs only the sound;
- Chrome and Edge share tab audio; Firefox and Safari do not, so the page says to use Chrome or Edge.

**Tests:** `site/test/capture.test.js`, with stand-ins for the browser (no real capture and no audio device).
Chrome's fake-capture flags were not used: a fake-microphone run on this Mac coincided with the audio watchdog
stopping it twice (2026-11-17), and the safe choice is to keep the harness away from the audio stack. Real
capture is checked by hand (below).

**Manual check, by Lewis** (attended, muted; the builder never starts it):

```
1. Open https://<the site>/listen in Chrome, signed in, with the web app switched on (BLUFF_WEBAPP=on).
2. Mute the Mac (the volume keys), then open a YouTube debate in another tab.
3. On /listen, tick "This tab is not a live call or meeting", press "Share a tab", pick the YouTube tab,
   tick "Also share tab audio", press Share.
4. The YouTube tab must not come to the front; /listen shows "Listening".
5. Try again without ticking "Also share tab audio": /listen must say to tick it.
```

## Live calls and meetings when sharing a tab (the L-01 question)

The extension refuses call and meeting sites by their address (`extension/call-sites.js`). A page that asks the
browser to share a tab is not told the tab's address, so the same block cannot be applied. What the web app does:

1. **A declaration first:** the "Share a tab" button is enabled only after the person ticks "This tab is not a
   live call or meeting". It says why ("where everyone would need to agree to being recorded").
2. **A best-effort name check:** if the browser gives the shared tab's name in the track's label, a known call
   service's name (`CALL_NAMES` in `site/lib/capture.js`) stops the share. Chrome may give an internal
   identifier instead of the name, so this cannot be relied on.
3. **The terms** say Bluff must not be used on live calls (already in the research's recommendation).

**For Lewis and the solicitor:** this is weaker than the extension's block. If it is not enough, the web app
could offer only the microphone fallback for sound playing nearby (decision 4), or not ship tab sharing.
