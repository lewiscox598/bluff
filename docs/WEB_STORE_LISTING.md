# Chrome Web Store listing (draft for Lewis)

**Status: draft, task P3-12s (plan task 12). For Lewis to read, change and approve before submitting.** Items marked **For Lewis to decide** are open. Everything else describes what the code does at commit time; each claim names where it comes from. Check the Chrome Web Store's current forms and policy wording on the day you submit, because the dashboard's fields and the required statements can change.

The package is built and checked with:

```
cd proxy && node package-extension.js
```

At the launch gate, run it with `--launch`. That fails until the test pass code and the options page are gone from the published build.

## Store listing

**Name.** For Lewis to decide: the name stays open until branding (plan, decision of 2026-11-14). "Bluff" is used below.

**Short description** (the summary, 132 characters at most):

> Flags possible logical fallacies in what is said in a tab, live, so you can stop and check the reasoning yourself.

**Category.** For Lewis to decide (Productivity or Education).

**Long description:**

> Bluff listens to the audio of one browser tab you choose, such as a debate, an interview or a video, and flags moments that may be weak steps in the reasoning. Most are possible logical fallacies, such as a straw man, a false dilemma or an ad hominem (twelve kinds in all). It can also note an answer that may not address the question, a number given without context, a claim given with no reason, a loaded word, or a slogan used in place of a reason. Each flag shows the words it is about, the kind of weak step, how sure Bluff is, and a plain explanation. You can jump back to the moment in the video, hide a flag you disagree with, and after you stop, see a breakdown of the session and ask questions about it.
>
> Bluff only points at possible problems in the reasoning. It does not check facts or detect lies, and it does not tell you who is right.
>
> How it works: when you click the Bluff button on a tab and press Start, Bluff sends that tab's audio to its server, which passes it to ElevenLabs to be turned into text. That text goes to Anthropic's Claude, which looks for possible weak steps. When you ask Bluff to explain a flag, break a session down or answer a question, the flags, a short passage of the text around each, and your question go to Anthropic the same way. Bluff does not store the audio, the transcript or the flags. On Bluff's current plan, ElevenLabs may keep the audio and transcripts. Before the first start, Bluff shows a notice explaining this, and listening needs your "I understand".
>
> Bluff needs an account and a subscription, set up on the Bluff website. Listening is limited to a monthly number of hours.

Sources: the 12 fallacies are in `docs/FALLACIES.md`; the other five kinds are `infra/deploy.sh` KINDS, as listed on the privacy page (`site/test/privacy-kinds.test.js`). What is sent and to whom: `extension/panel.html` (the consent notice), `proxy/session.js` and `proxy/analyser.js`. Nothing is stored: plan security item 7, `proxy/session-logging.test.js` and `proxy/migrate.test.js` (no column could hold text). The breakdown and questions: `proxy/review.js`. The monthly cap: `proxy/limits.js`, 20 hours.

**For Lewis to decide:** the price wording, and whether the long description names the price and the cap.

**Graphics.** For Lewis to decide: the 128 by 128 icon, at least one screenshot (1280 by 800 or 640 by 400), and the small promotional tile (440 by 280). None is made yet. Screenshots should show the side panel and the on-page B over a public video, with no personal data in view.

**Support and contact.** For Lewis to decide: the support email or address shown on the listing. The privacy page's controller details are also still open (`site/app/privacy/page.jsx`).

**Website and privacy policy.** The site's `/privacy` page, once the site is live at its final address. For Lewis to decide: the address (today it is `https://bluff-site-3e5ed6.azurewebsites.net`), and the privacy draft must be finished first (see "Before submitting").

## Single purpose

> Bluff has one purpose: to flag possible weak steps in the reasoning, such as logical fallacies, in the speech playing in a browser tab the user chooses, while it plays.

Every permission below serves that purpose and nothing else.

## Permission justifications

One entry per permission in the published manifest (`proxy/package-extension.js` checks the list is exactly these seven). There are no host permissions and no content scripts declared in the manifest.

| Permission | Justification |
|---|---|
| `tabCapture` | To capture the audio of the one tab the user started Bluff on, so it can be transcribed and checked for fallacies. Capture starts only when the user presses Start in Bluff's panel, and stops on Stop or when the tab closes. |
| `offscreen` | Manifest V3 service workers cannot hold a media stream. An offscreen document holds the captured tab audio, plays it back to the user (capturing a tab mutes it), and streams it to Bluff's server. It exists only while listening. |
| `activeTab` | Clicking the Bluff toolbar button grants access to that one tab only. That grant is what lets Bluff capture the tab and show its marker on the page, without asking for access to any website. |
| `scripting` | To add Bluff's own marker (the "B") and its replay controls to the page being listened to, using the activeTab grant from the user's click. Only Bluff's packaged script is injected; no remote code. |
| `identity` | To sign in to the user's Bluff account through Chrome's sign-in window (`chrome.identity.launchWebAuthFlow`), and to renew that sign-in silently before it expires. |
| `storage` | `chrome.storage.local` keeps Bluff's settings and which version of the consent notice the user accepted. `chrome.storage.session` keeps the sign-in token in memory only, cleared when Chrome closes. |
| `sidePanel` | Bluff's interface is a side panel for the tab being listened to: Start and Stop, the flags, their explanations and the breakdown. |

Sources: `extension/manifest.json`, `extension/background.js` (capture, injection, panel), `extension/offscreen.js`, `extension/sign-in.js`, `extension/credentials.js`.

**Remote code:** No. All scripts are in the package. The CSP is `script-src 'self'; object-src 'self'`, and the package check finds no `eval`, `new Function` or remote script (`proxy/package-extension.test.js`).

## Privacy practices (the dashboard's data-use form)

What the extension handles, as the form asks. This must match the privacy policy; see "Before submitting".

| Data type in the form | Collected? | What and why |
|---|---|---|
| Website content | Yes | The audio of the tab the user chose, while listening, and the text transcribed from it. It is sent to Bluff's server, and on to ElevenLabs (transcription) and Anthropic (fallacy checks), only to provide the flags. When the user asks Bluff to explain a flag, break a session down or answer a question, the flags (each with its quote and about 600 characters of the text around it) and the user's question go through Bluff's server to Anthropic, only to give that answer. None of this is stored by Bluff. On Bluff's current plan, ElevenLabs may keep the audio and transcripts (privacy page, "What the processors keep"). |
| Authentication information | Yes | The sign-in token from Bluff's Microsoft sign-in, kept in memory in the browser and sent to Bluff's server to identify the account. Bluff never sees the password. Linked to the account on Bluff's server, not in the extension: which notice version was accepted, and the seconds of listening each billing period, for the monthly cap. |
| Personally identifiable information | For Lewis to decide | The extension itself does not read or send the user's name or email. The account's email is held by Microsoft's sign-in service, and Bluff's database keeps only an internal ID and the sign-in ID. Decide whether the sign-in ID counts here. |
| Financial and payment information | No (in the extension) | Payment is on the website, on Stripe's page. The extension never handles it. |
| Health, personal communications, location, web history, user activity | No | Bluff reads the tab's title and address only to show them in its own panel; they are not sent. It does not record clicks or keystrokes. |

Sources: what is sent, `extension/offscreen.js` and `extension/review-client.js` (`proxy/review.js`: about 600 characters of context per flag); the tab title and address shown only locally, `extension/background.js` (`panelState`) and `extension/panel.js`; the processors, `proxy/processors.test.js`; the database columns, `proxy/migrate.test.js`.

**Certifications the form asks for** (draft answers, for Lewis to confirm):
- Bluff does not sell or transfer user data to third parties, outside the approved use cases. The processors above handle data only to provide Bluff's feature.
- Bluff does not use or transfer user data for purposes unrelated to its single purpose.
- Bluff does not use or transfer user data to determine creditworthiness or for lending.

**Limited Use statement.** The Chrome Web Store asks for a statement like this one, shown on the website (the privacy page already lists it as open):

> The use of information received from this extension will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

**For Lewis to decide:** confirm the current required wording on the Chrome Web Store's program policies page, and where on the site it goes.

## Before submitting

These gaps block an honest listing; each is reported to the orchestrator with task P3-12s:
1. **The privacy draft's legal points are open.** Its facts were brought up to date with the code (sign-in, the account page, the consent notice, deletion, silence metering, the processors), but every "For Lewis to decide" block in `site/app/privacy/page.jsx` must be decided before the page can be the listing's privacy policy.
2. **The test pass is still in the published build.** Eight files and the options page (launch gate). `node package-extension.js --launch` must pass.
3. **The name, graphics, support contact, price wording and the site's final address** are open (above).
4. **Lewis registers as a Chrome Web Store developer and pays the fee** (plan task 12), then uploads the zip from `package-extension.js` and pastes in the text above.
