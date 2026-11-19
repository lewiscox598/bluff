# Store privacy answers (drafts for Lewis)

**Status: drafts only, task P4-17 prep. Nothing here has been submitted.** These are proposed answers for the App Store privacy labels and Google Play's Data safety form for the phone app, plus a check of the Chrome Web Store listing (`docs/WEB_STORE_LISTING.md`) against the privacy page (`site/app/privacy/page.jsx`). Each answer names its source in the code. Items marked **For Lewis to decide** are open.

What the forms ask was read from Apple's and Google's own pages on 19 November 2026:
- Apple: https://developer.apple.com/app-store/app-privacy-details/
- Google: https://support.google.com/googleplay/android-developer/answer/10787469 (the second half of this page was not read word for word, so the deletion question below needs checking on the form itself)

Check the forms again on the day of submission, because both can change.

## What the phone app does today

This is the build as the code stands (`mobile/`, tasks P4-12 and P4-14). If iOS screen-capture audio (P4-16) or Android playback capture (P4-15) is added, these answers need redoing.

- **Sign-in.** The app opens Bluff's sign-in page, run by Microsoft Entra External ID, in the system browser. The person types their email and password there, not in the app. The app keeps only a refresh token, in the phone's secure store (Keychain or Keystore), on this device only. Sources: `mobile/src/sign-in.ts`, `mobile/src/credentials.ts`.
- **Listening.** After the person accepts the phone's notice, the app sends microphone audio over an encrypted websocket (`wss://`) to Bluff's server. The server passes it to ElevenLabs for transcription, and the text to Anthropic. Bluff's server does not store audio or text, but ElevenLabs may keep audio and transcripts on Bluff's current plan. Anthropic deletes API data within 30 days (privacy page, "What the processors keep"). Sources: `mobile/src/connection.ts`, `mobile/App.tsx`, `proxy/session.js`, `proxy/analyser.js`.
- **No account ID goes to the processors.** `proxy/session.js` and `proxy/analyser.js` send audio and text only.
- **What the server keeps.** For the account, the server records the version of the phone notice the person accepted and the seconds of listening, for the monthly cap. Sources: `proxy/api.js` (phone connections), `proxy/limits.js`, `proxy/db/migrations/001_schema.sql`.
- **Notes.** Notes come back as cards, held in the app's memory only. Source: `mobile/src/cards.ts`.
- **What the app doesn't have.** No analytics, crash reporting, advertising or tracking SDK. The dependencies are expo, expo-audio, expo-auth-session, expo-crypto, expo-secure-store, expo-status-bar, expo-web-browser, react and react-native. There is no purchase screen (`docs/STORE_PAYMENT_RULES.md`).
- **The phone does not use the explain or breakdown calls.** `mobile/App.tsx` makes none.

## App Store privacy labels (draft)

Apple counts data as collected if it leaves the device and the developer or a partner can access it for longer than it takes to serve the request. Its page names no exception for service providers. Because ElevenLabs may keep audio and transcripts, they count as collected.

**Tracking: No.** Nothing is combined with other companies' data for advertising, and nothing goes to a data broker.

| Data type (Apple's name) | Collected? | Linked to the person? | Purpose | Why |
|---|---|---|---|---|
| User Content: Audio Data | Yes | No (see below) | App Functionality | Microphone audio while listening. ElevenLabs may keep it (privacy page). |
| User Content: Other User Content | Yes | No (see below) | App Functionality | The transcribed text, sent to Anthropic, which keeps it up to 30 days. |
| Contact Info: Email Address | Yes | Yes | App Functionality | Typed on Bluff's sign-in page run by Microsoft, which keeps it for Bluff's account. Apple counts data that partners can access, so the answer is Yes, linked (the conservative answer, settled with bluff-d3 on 19 November 2026). Bluff's own server never receives it and its database has no email column (`proxy/db/migrations/001_schema.sql`); the phone app doesn't read it, and the extension reads it from the ID token only to show it in the panel (`extension/credentials.js`). |
| Identifiers: User ID | Yes | Yes | App Functionality | The account ID and the sign-in ID, held in Bluff's database (privacy page, "Your account"). |
| Usage Data: Other Usage Data | Yes | Yes | App Functionality | The seconds of listening each billing period, for the monthly cap, and which notice version was accepted. |
| Diagnostics (any) | No | | | No crash or performance reporting in the app. |
| Purchases, Financial Info, Location, Contacts, Browsing History, Search History, Health, Sensitive Info | No | | | None is read or sent by the app. |

**Not linked, for audio and text.** Bluff's server knows which account a stream comes from while it is relaying it, but stores neither audio nor text. ElevenLabs and Anthropic get no account ID. **For Lewis to decide:** "Not linked" is the honest reading of the code. Answering "Linked" would be stricter than the facts but would never understate anything.

Not listed, because Apple says data used to serve one request and then discarded need not be: the sign-in token sent with each connection, and the internet address the server remembers for up to 10 minutes after a failed sign-in (privacy page).

## Google Play Data safety (draft)

Google counts data as collected when it leaves the device. Sending it to a service provider that processes it for Bluff is not "sharing". "Ephemeral" processing means the data is kept in memory no longer than the request needs. Audio and text don't qualify as ephemeral, because ElevenLabs may keep them.

**Is all collected data encrypted in transit? Yes.** The API connection is `wss://` and sign-in is `https://`. Sources: `mobile/src/auth-config.ts`, `API_URL` and `AUTHORITY`.

**Shared with third parties? No.** ElevenLabs, Anthropic, Microsoft and Stripe act as service providers for Bluff (privacy page, "Who processes data for Bluff").

| Data type (Google's name) | Collected | Shared | Ephemeral | Required or optional | Purpose |
|---|---|---|---|---|---|
| Audio: Voice or sound recordings | Yes | No | No | Required | App functionality |
| App activity: Other user-generated content | Yes | No | No | Required | App functionality (the transcribed text) |
| Personal info: Email address | Yes | No | No | Required | Account management |
| Personal info: User IDs | Yes | No | No | Required | Account management, App functionality |
| App activity: App interactions | Yes | No | No | Required | App functionality (listening seconds for the cap) |
| App info and performance (any) | No | | | | |
| Location, Financial info, Messages, Photos and videos, Contacts, Calendar, Files and docs, Web browsing, Health and fitness | No | | | | |

**Can people ask for their data to be deleted? Yes.** Deleting the account from the account page on the website cancels the subscription and deletes the account, subscription, usage and consent records. The sign-in account is removed by hand later (privacy page, "Deleting your account"). Sources: `site/lib/deletion.js`, `site/app/account`.

**For Lewis to decide:**
- **Play's account deletion rule** (read on 19 November 2026 from https://support.google.com/googleplay/android-developer/answer/13327111 and the User Data policy, https://support.google.com/googleplay/android-developer/answer/9888076). It applies even when the account is made in a browser the app opens. The app needs a prominent in-app path; that path may be a link to a web page where the person deletes the account. A separate web link goes in the Data safety form and in Play Console, and that page must name the app and make deletion easy to find. Deleting must also delete the account's data, and freezing an account doesn't count. Data kept for a legitimate reason must be explained.
- **Blocked: the in-app path.** The app has none yet. The website's delete button is on `/account`, which also shows Subscribe. A signed-out person who signs in on the website always lands on `/account`. So a link from the app would lead on to payment, which `docs/STORE_PAYMENT_RULES.md` rules out for the app. A compliant path needs a page with only the delete button, no payment links and no site navigation, plus a sign-in that returns to that page. That changes how sign-in behaves today, so it waits for approval.
- **Removal by hand.** The sign-in account is removed by hand within a month (the privacy page's Draft "removing the sign-in account"). Check that this counts as deletion, not freezing: the account can't be used meanwhile, and its data is already gone.
- How long the sign-in account can wait for removal by hand (the privacy page's Draft "removing the sign-in account").

## Chrome Web Store listing against the privacy page

`docs/WEB_STORE_LISTING.md` was read beside `site/app/privacy/page.jsx` as committed.

Matches:
- The same processors and roles: ElevenLabs for transcription, Anthropic for fallacy checks, Microsoft for sign-in, and Stripe on the website only.
- Bluff does not store audio or transcripts. Flags live only in the open panel.
- The tab's title and address are shown in the panel and not sent.
- The token is held in Chrome's session storage, and the accepted notice version in local storage.
- No payment details in the extension.
- The listening notice comes before the first start, and needs "I understand".
- The Limited Use statement is open in both.

Gaps to fix before submitting. Gaps 1 to 4 were fixed in `docs/WEB_STORE_LISTING.md` on 19 November 2026, including the single-purpose line, and gap 5's records are now named in the form's "Authentication information" row. Gap 6 is still for Lewis:

1. **What Bluff looks for.** The long description lists only fallacies ("a straw man, a false dilemma, an ad hominem and nine others"). The privacy page also lists five other kinds that are switched on (question dodging, number without context, claim with no reason given, loaded word, slogan instead of a reason). The single-purpose statement says the same: "flag possible logical fallacies". Suggested fix: "possible weak steps in the reasoning, such as logical fallacies". **For Lewis to decide**, because the single-purpose wording is what reviewers check permissions against.
2. **What ElevenLabs keeps.** The long description says "Bluff does not store the audio, the transcript or the flags". That is true, but on its own it reads as if nothing is kept anywhere. The privacy page says ElevenLabs may keep audio and transcripts. Suggested addition, in the privacy page's words: "On Bluff's current plan, ElevenLabs may keep the audio and transcripts."
3. **The words in the data-use form.** The "Website content" row says ElevenLabs "keeps" audio. The privacy page says "may keep". Use "may keep" in both.
4. **Explain, breakdown and questions.** The privacy page says that asking Bluff to explain a flag, break a session down or answer a question sends the flags, about 600 characters of text around each, and the person's question to Anthropic through Bluff's server. The data-use form's "Website content" row covers only the audio and its transcript. Add this to that row. **For Lewis to decide:** whether a typed question also belongs under "Personal communications" (the draft says no, because it is a question to Bluff, not a message to a person).
5. **Usage records.** The privacy page says the server keeps the seconds of listening each billing period and the accepted notice version, both linked to the account. The data-use form mentions neither. They come from the server rather than the extension, but the form asks what the extension collects. **For Lewis to decide:** whether to name them under "User activity" (the draft says no, because the form defines that as clicks, mouse, scroll and keystrokes, which Bluff doesn't record). Either way, mention them in the "Authentication information" row's explanation.
6. **Graphics.** The listing says "None is made yet". They now exist in `design/store/`: the 128 px icon, the 440×280 small promo tile, and 1280×800 screenshots in light and dark. Each was made by `site/scripts/brand-assets.js` in the silent harness, with a placeholder video and invented flags. The listing asks for screenshots over a public video, so **for Lewis to decide:** whether to replace the placeholder with a real public video before submitting.
7. **Features switched off.** Sharing a note, spot it first, practise mode, the argument map and the web app are Drafts on the privacy page and off in the code. The listing mentions none of them. Leave it that way until each is signed off.
