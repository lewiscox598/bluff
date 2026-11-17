# Phase 4 plan: website and brand, a web app, and phone apps

Status: Lewis approved Phase 4 on 2026-11-17, and the name stays Bluff. This plan is written for his review. No Phase 4 code is written until a task message says so. The one exception is task P4-02, the brand direction mockups, which are design only.

Written by the builder on 2026-11-17, from the orchestrator's two research reports of that day (web app capture, and phone capture), as summarised in its task message, and from the Phase 3 plan and code. The research reports themselves were not re-read for this plan. Every vendor fact below is marked "from the research". Each task re-checks the facts it relies on against the live docs before building, as Phase 3 did, and records anything the docs do not confirm.

## Decisions for Lewis

1. **The domain.** Candidates from the research: callbluff.app, callbluff.co.uk, spotbluff.com. You buy it; tasks P4-06 and P4-07 wait for it.
   - Recommended: a .com or .co.uk you can keep for good, plus the .app if cheap.
   - Check trademarks before buying. "Bluff" has class-9 marks in the US (name research, 16 to 17 November).
2. **The brand direction.** Task P4-02 shows 2 or 3 distinct directions as mockups, all keeping today's colours and fonts. You pick one, or a mix.
3. **Selling on phones.** Apple and Google have their own rules for paid digital subscriptions bought inside an app. Options:
   - A. Sign-in only in the apps, with subscribing on the website. Recommended to start, if the stores allow it for this kind of app.
   - B. In-app purchase through the stores, at their commission.

   Task P4-13 researches the current UK rules before any store submission. **Not confirmed.**
4. **Listening by microphone, in the room** (web app fallback and phone v1). This hears people who did not choose to be analysed: a conversation, a meeting, a lecture. That is a bigger privacy and legal question than tab audio.
   - Recommended: word it as "audio playing near you, such as a TV or radio", with a clear notice and the same consent.
   - Ask the solicitor before launch. The open lawful-basis item from Phase 3 grows here.
5. **Phone capture beyond the microphone.** Each step is its own go or no-go after its prototype:
   - Android playback capture (task P4-15);
   - iOS screen-capture audio (task P4-16), after a one-day real-device prototype.
6. **Developer accounts:**
   - Apple: $99 a year, individual or organisation. An organisation needs a legal entity, which ties to the legal-name decision.
   - Google Play: $25 once. A new personal Play account needs 12 testers opted in for 14 days before it can publish (from the research), so it should start early (task P4-12).
7. **Devices for testing.** The phone tasks need at least one real iPhone and one Android phone. Which do you have, and on which OS versions?
8. **Session history on the device** (web app). Saving past sessions in the browser is new data, even though it never leaves the device. Recommended: on by default with "Delete all history" beside it; or off unless switched on. Your choice.

## What carries over from Phase 3

Every standing rule stays:
- Secrets only in Key Vault, never printed, on a command line or on disk, and `.env` untouched.
- Scripts run by you or the orchestrator; Claude Code runs no Azure command.
- Stripe test mode with restricted keys.
- Silent test harnesses: headless, `--mute-audio`, the pmset watchdog, and no attended run without a go-ahead.
- One test per real risk, mutation checks on the key ones, skips and folds listed.
- No new dependency, migration or manifest permission without asking.
- British English, and no em dashes.

The API, its limits, the verifier stage and the account model are shared by every client (extension, web app, phone apps). One subscription covers them all.

## Architecture changes

- **The API's front door.**
  - Today it accepts websocket upgrades only from the extension's origin (`chrome-extension://ijmnaofgeenpabmhgglmpcibjnepacgf`).
  - The web app adds the site's origin (the real domain).
  - The phone apps send no Origin header, so a connection with no Origin is allowed only when its first message is a sign-in token. The test pass is never accepted without the extension's origin.
  - Each client is told apart in logs by a short client name, never an ID.
- **Audio format.** Every client sends what the extension sends: 16-bit PCM, mono, at the rate the API expects, in the same frames with the same `frame` messages. The phone apps resample on the device.
- **Sign-in.**
  - The web app uses the site's existing session. The browser page needs a token for the websocket, so the site gets a small route that returns a short-lived API token for the signed-in user. That needs a scope for the site's registration (a tenant change, by script).
  - The phone apps sign in with the authorisation code flow and PKCE through the system browser, as the extension does. They need new redirect URIs on a new public-client registration, by script.

  The token's audience, issuer and checks are unchanged.
- **The site.**
  - New pages for the web app and onboarding.
  - The Permissions-Policy changes from `camera=(), microphone=(), geolocation=()` to allow `display-capture` and `microphone` for the site itself, on the listening page only.
  - The CSP gains the API's websocket address in `connect-src` for that page.

## Security additions (to the Phase 3 table)

| # | Requirement | Mechanism | How it is tested |
|---|---|---|---|
| 9 | Web app capture | Capture starts only from a click (a user gesture), and only after the consent notice is accepted. The page checks the shared stream has an audio track and stops with guidance if not. Permissions-Policy allows display-capture and microphone on the listening page only. | A browser test with a fake media stream: no start without a click; no audio track gives the guidance and sends nothing; other pages refuse `getDisplayMedia`. The header test covers every page. |
| 10 | On-device history | Sessions are stored in IndexedDB on the device only, never sent. Export is a local file. "Delete all history" empties it. | Unit tests on the store, and a test that no history read leaves the page (no fetch or websocket carries it). |
| 11 | Phone apps | Tokens in the OS secure store (iOS Keychain, Android Keystore) through the framework's secure storage. No secret in the app bundle. Background audio only while listening, with the OS's visible indicator and notification. | A bundle secret scan as for the extension zip. Tests that sign-out clears the secure store. A manual check of the indicator on each OS. |
| 12 | API origins | The extension origin or the site's origin, or no origin with a token. A pass only with the extension origin. | Upgrade tests for each case, including a foreign origin refused and a pass without the extension origin refused. |

## Cost

| Item | Cost | Note |
|---|---|---|
| Domain | about £10 to £40 a year | Depends on the ending. You buy it. |
| Custom domain and certificate on App Service | £0 expected | An App Service managed certificate (from the research; confirm in task P4-07). |
| Apple Developer Program | $99 a year | Needed for TestFlight and the App Store. |
| Google Play developer account | $25 once | The 12-tester, 14-day closed test comes first (from the research). |
| Building the phone apps | £0 expected | Expo's free tier for builds, if its limits suffice; confirm in task P4-12. Otherwise local builds. |
| Listening | as now | Same price per hour (about $0.51 measured, plus about £0.021 an hour for the Sonnet check). Phone and web listening count towards the same monthly cap. |

## Task sequence

Website first (it sells the product and is needed by every client), then the web app, then the phones. Each task is committed on its own, and each check is a test unless it says otherwise.

### Website

1. **P4-02: brand directions (design only).** Two or three distinct directions, each keeping today's colours and fonts. Each shows a landing hero, a pricing card, the side panel and the on-page B, light and dark, with a one-paragraph rationale.
   - **Check:** PNGs in `design/mockups/` (light and dark), contrast figures at or above BRIEF.md's, and no new font or colour token. **Lewis decides** (decision 2).
2. **P4-03: the chosen brand, applied.**
   - The site, the extension (panel, B, icons) and the Web Store graphics.
   - The tenant's sign-in page branding, by a reviewed script through Microsoft Graph's company branding (no portal).
   - **Check:** the screenshot comparisons, the contrast figures, `tokens.css` copies still exact, and the extension package check.
3. **P4-04: selling content.**
   - **A demo of a flag happening,** recorded from the real built panel and on-page B in the silent harness, with synthetic flags and a placeholder video (no real audio, no copyrighted footage), exported as a short muted video and a poster image.
   - **How it works:** three plain steps, matching the privacy page.
   - **Real examples:** short quotes from public-domain or openly licensed debates. Hansard is under the Open Parliament Licence (to confirm), with attribution. Each example says "possible".
   - **FAQ** and **comparisons:** factual, dated and sourced, with no claims about competitors that the sources do not make.
   - **Check:** the demo is made only by the harness (the pmset watchdog stays on); every claim has a source comment; and the drafts are marked for Lewis where they are judgements.
4. **P4-05: onboarding, install guide, account and billing.**
   - After sign-up: a short checklist (install, sign in, accept the notice, try a video).
   - A step-by-step install guide with screenshots of the real build.
   - The account page finished: plan and renewal date, the Stripe invoices link through the portal, and the cancellation state shown.
   - **Check:** page tests, screenshot comparisons, and the billing route tests.
5. **P4-06: the domain, by script, once you have bought it** (decision 1).
   - The DNS records you set at your registrar, printed by a script.
   - Then `infra/site-domain.sh`: the App Service custom domain and managed certificate, a read-only check first and STOP messages throughout.
   - **Check:** dry run and check-az-args. After you run it: https on the domain, HSTS, and the certificate's issuer and expiry read back.
6. **P4-07: switching every URL to the domain.**
   - `BLUFF_SITE_URL`, through site-settings.
   - The tenant's redirect URIs: the hosted callback, by Graph script, keeping the old one until the switch is proven.
   - Stripe's URLs: built from `BLUFF_SITE_URL` already, so nothing changes there; the webhook stays on the API's address.
   - The extension's `site-url.js`, and the extension's CSP if the API moves.
   - deploy-site.sh's post-checks, on the new host.
   - **Check:** the public-URL test with the new origin, the deploy checks, a real sign-in on the domain (Lewis), and the old host redirecting to the new.

### Web app (Chrome and Edge on a computer)

7. **P4-08: capture spike** (from the research):
   - `getDisplayMedia` with `audio: true` (Chrome 74 and later, Edge; Firefox and Safari do not share tab audio);
   - `preferCurrentTab`, `selfBrowserSurface` and `systemAudio` set so the picker favours a tab, with "Share tab audio" ticked;
   - a user gesture required, and `setFocusBehavior` within 1 s, so the shared tab does not take focus.

   - The page then checks for an audio track and, if there is none, explains how to tick "Share tab audio" and try again.
   - **Check:** a harness test with Chrome's fake capture flags (no real audio, `--mute-audio`): no start without a click, no audio track gives the guidance, and an audio track starts streaming.
   - **Manual check:** an attended check by Lewis on a real tab, muted.
8. **P4-09: the API and the site for the web app.**
   - The API accepts the site's origin (security item 12).
   - The site's short-lived token route, and its tenant scope by script.
   - The Permissions-Policy and CSP for the listening page.
   - **Check:** the upgrade tests, the header tests for every page, and the token route's CSRF, session and rate limit.
9. **P4-10: the listening page.**
    - The flags beside the shared tab, or in a Document Picture-in-Picture window (Chrome and Edge 116 and later, from the research) that stays on top while the user watches.
    - The same consent notice and versions, the same review connection (explain, break down, questions), and the panel's logic reused from `panel-view.js`.
    - **Microphone fallback** (decision 4): `echoCancellation`, `noiseSuppression` and `autoGainControl` all off, so the speech is heard as played.
    - **Check:** browser tests with fake streams, with no real audio: start, flags, Picture-in-Picture open and close, the fallback chosen only by the user; plus screenshots in both themes.
10. **P4-11: on-device history** (decision 8).
    - IndexedDB, holding flags, explanations and the page's title and time. Never audio or a transcript.
    - Export as a JSON or text file. "Delete all history".
    - `navigator.storage.persist()` asked only after the user saves a session.
    - The privacy page updated.
    - **Check:** the store tests, the "nothing leaves the device" test, and the privacy facts test.

Not built:
- **Capture from a YouTube link or embed.** YouTube's API policy (III.I.7, from the research) and its terms forbid downloading or separating its audio.
- **Upload mode:** deferred.

### Phones (React Native with Expo)

11. **P4-12: accounts and the long lead times.**
    - Lewis creates the Apple and Google developer accounts (decision 6).
    - The builder sets up the Expo project, CI-free, with local builds or Expo's free tier.
    - **Start the 12-tester, 14-day Play closed test** as soon as any internal build exists, because it gates production.
    - **Check:** the accounts exist (Lewis), and an internal build installs on both phones.
12. **P4-13: store rules for paying** (decision 3). Read the current Apple and Google rules for a subscription sold on the web and used in an app, in the UK. Then choose sign-in-only or in-app purchase, before any listing is written.
    - **Check:** a sourced note in DECISIONS.md, decided by Lewis.
13. **P4-14: phone v1, the microphone.**
    - Sign-in in the system browser with PKCE, and the token in the secure store.
    - The consent notice.
    - Listening by microphone:
      - iOS: `AVAudioSession` category `playAndRecord` with `mixWithOthers`, and the `audio` background mode;
      - Android: a microphone foreground service with its notification (from the research).
    - Flags as cards, and the same websocket API.
    - **Check:**
      - unit tests on the audio framing and resampling against the extension's format;
      - API tests with no Origin plus a token;
      - a bundle secret scan;
      - a manual check on both phones, muted, in a quiet room, with a recorded radio clip played by Lewis.
14. **P4-15: Android playback capture** (decision 5).
    - `AudioPlaybackCapture` with `MediaProjection`, with consent each session and a `mediaProjection` foreground service.
    - Play's declaration, with a demo video.
    - It stops when the screen locks on Android 15 QPR1 and later (from the research).
    - **Test first whether YouTube allows its audio to be captured.** Apps can opt out of playback capture, and if YouTube does, the main use case is not there.
    - **Check:** the prototype on a real phone, then the go or no-go (Lewis).
15. **P4-16: iOS screen-capture audio** (decision 5).
    - A one-day real-device prototype of ScreenCaptureKit on iOS 27: `SCContentSharingPicker`, with the screen-capture background mode (from the research; **iOS 27 availability not confirmed by the builder**).
    - ReplayKit is not used: deprecated in 27, from the research.
    - **Check:** the prototype, then the go or no-go (Lewis).
16. **P4-17: phone store submissions.**
    - App Store privacy labels and Play's Data safety form, matching the privacy page.
    - Screenshots from real builds, and the review notes, including the microphone and capture explanations.
    - **Check:** a submission checklist, and a secret scan of each store bundle.
17. **Phase 4 gate.**
    - Every security test, old and new, runs together.
    - The privacy page and the processor list match every client.
    - The solicitor's review covers microphone listening (decision 4).
    - Lewis approves each store submission.

### Product track ("then what?" after a flag)

From Lewis's product directions (DECISIONS.md, 2026-11-17). It starts once P4-06 (the brand on the site) is deployed. Order: 18 first; then 19 to 21. Pricing and feature tiers come after these, starting with a proper competitor analysis, which waits for Lewis's go-ahead. Every task keeps the rule that a flag is "possible", never a verdict.

18. **P4-18: the fair version and a question to ask.**
    - Each flag, when opened, also shows a fairer, stronger version of the speaker's argument (steelmanned) and one question it raises. It is generated in the plain-explanation call that already runs once per opened flag (P3-12b), as two more fields, so no new call and nothing for flags nobody opens.
    - The panel and the on-page B show both under the reason, with the same "Fairly sure" or "Less sure" label; the site's demo and hero note follow once it is built.
    - Prompt: the fair version restates the argument at its strongest without agreeing or disagreeing; the question is open, and never "Are you lying?" or a yes/no that implies one.
    - Cost: about 80 more output tokens per opened flag, measured on a sample before switching it on, and added to the per-hour figure in Cost.
    - **Check:** schema and validation tests for the new fields, with the old shape still accepted; panel and B tests by keyboard; a wording test over a fixed sample (no "wrong", "lie", "false" or "verdict" said of the speaker; "possible" kept); the measured cost per opened flag; and Lewis approves the wording on ten real examples.
19. **P4-19: moment cards and the after-debate summary.**
    - A moment card: an image or a link card with the quote, the note and a link to that second of the video. The after-debate summary: the session's notes in time order, with the same wording.
    - Images are drawn on the device from the panel's data (no new server storage); a link card carries no transcript in its URL.
    - Wording is defamation-safe: the speaker's exact words, attributed only as the page attributes them, "possible" on every card, and a fixed footer ("Bluff suggests; it does not judge").
    - **Check:** card and summary rendering tests (text inserted as text, never HTML), a test that every card says "possible", privacy-page drafts for what a shared card contains, and **Lewis and a solicitor review the card wording** before it ships (a Draft block until then).
20. **P4-20: skill-building.**
    - "Spot it first": before a flag shows, the player can mark the words they think are weak; Bluff then shows its own note, and the two are compared without a score that implies Bluff is the right answer.
    - Your own patterns over time (which kinds you spot, which you miss), kept on the device only, with a way to clear them.
    - **Check:** game-state tests by keyboard, a storage test that nothing leaves the device (no network request carries pattern data), the clear control, and reduced-motion parity.
21. **P4-21: practise mode.**
    - Flags your own speech, through the microphone, for interview or debate practice, on the web app and the phones. It reuses the capture and analyser paths of P4-08 onward.
    - Privacy of the user's own voice: a separate notice before the microphone is first used, the audio handled exactly as tab audio (sent for transcription and analysis, not kept), nothing saved unless the user saves a summary, and bystanders named in the notice (see decision 4).
    - **Check:** the notice-before-capture test, permission tests per platform, a test that practise sessions count towards the same cap, the privacy page's drafts updated, and a speech-coaching comparison in the competitor analysis before pricing.

## Risks

- **Store payment rules** (decision 3) may force in-app purchase, at a commission, on the phones.
- **YouTube may opt out of Android playback capture** (P4-15). The phone apps would then be microphone-only for YouTube.
- **iOS 27's capture APIs** are new and unconfirmed here; the one-day prototype decides (P4-16).
- **Microphone listening** hears bystanders: a privacy and legal risk, and harsher in places where recording a conversation needs everyone's consent (decision 4).
- **Cost:** phones make listening easier, so heavy users may reach the cap more. The cap and the per-hour cost hold, but watch the first months' bills.
- **Play's 14-day closed test** delays the first Android release. Starting it early (P4-12) is the mitigation.
- **Maintenance:** three clients share one API, so a protocol change needs all three updated. The protocol is versioned from P4-09.

## Deferred

- Upload mode (a recording file).
- Capture from YouTube links or embeds (not allowed; see above).
- Firefox and Safari on computers (no tab audio in screen sharing).
- Desktop apps.
- Moving the API to the domain (`api.<domain>`), unless P4-07 shows it is needed.

## Sources

- The orchestrator's research reports of 2026-11-17, on web app capture and on phone capture. Their facts are marked "from the research" above, and each task re-checks them in the live docs before building.
- `docs/PHASE3_PLAN.md`, DECISIONS.md and the Phase 3 code, for everything that carries over.
