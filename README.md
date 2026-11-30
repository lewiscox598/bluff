# Bluff

Bluff listens to a debate, an interview or a video and points out possible logical fallacies within seconds. It is a Chrome extension, with a web app and phone apps on the way. Each note says "possible", never a verdict: it marks the words, names the fallacy and gives one plain reason. Bluff does not check facts or detect lies.

![The on-page B opened on a note: the quote, a possible false dilemma, a plain explanation, the point at its strongest and a question to ask](docs/readme/on-page-b.png)

*The on-page B, opened on a note. The video and the speech are invented placeholders.*

![The side panel listing two possible fallacies beside a placeholder video](design/store/screenshot-1280x800-light.png)

*The side panel keeps every note from the session.*

![The Bluff website's home page](docs/readme/site-home.jpg)

*The website.*

## How it works

1. **Audio.** The extension captures the sound of the tab you choose. The tab stays audible.
2. **Transcript.** The audio streams to the Bluff API, which sends it to ElevenLabs Scribe for a live transcript.
3. **Analyser.** Every few seconds, Claude Haiku reads the last 30 seconds or so of transcript. It looks for 12 well-known fallacies, plus the other kinds of note that are switched on, and suggests possible notes.
4. **Check.** Claude Sonnet checks each suggestion. It drops the weak ones and marks the rest "Fairly sure" or "Less sure".
5. **Note.** The note goes back to the browser. The on-page B shows a count, and the side panel lists each note with its quote and reason.

```
tab audio -> extension -> Bluff API -> live transcript -> analyser -> check -> note on the page
```

The API holds the keys, so the extension never sees them. Bluff's servers do not store audio or transcripts.

The fallacies, with what counts and what does not, are defined in [docs/FALLACIES.md](docs/FALLACIES.md). The analyser builds its prompt from that file.

## What is in each folder

| Folder | What it holds |
|---|---|
| [extension/](extension/) | The Chrome extension (Manifest V3, plain JavaScript): tab capture, the side panel and the on-page B. |
| [proxy/](proxy/) | The Bluff API (Node): sign-in checks, the transcript relay, the analyser, usage limits and billing. Most of the tests live here. |
| [site/](site/) | The website (Next.js): home, pricing, sign-up, account, install guide, privacy and terms, and the web app's listening page. |
| [mobile/](mobile/) | The phone app (React Native with Expo, TypeScript): sign-in and listening by microphone. |
| [infra/](infra/) | Scripts that set up, deploy and check the hosted service. |
| [design/](design/) | Design tokens, the brief, the mockups, the brand prototype and the Web Store graphics. |
| [docs/](docs/) | Plans, the fallacy definitions, design notes and draft legal documents. |

The root also holds [HANDOFF.md](HANDOFF.md) (the original brief), [WORKFLOW.md](WORKFLOW.md) (how the build sessions work together), [DECISIONS.md](DECISIONS.md) (every decision with its date) and [TOOLS.md](TOOLS.md).

## Run it locally

You need Node 20.9 or later, and Chrome.

### Run the tests

The tests are offline and silent. They need no keys.

```
cd proxy
npm install
npm test
```

```
cd site
npm install
npm test
```

```
cd mobile
npm install
npm test
```

### Run the website

```
cd site
npm install
npm run dev
```

Then open http://127.0.0.1:3000 in your browser.

### Load the extension

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose Load unpacked and select the `extension` folder.
3. Click Bluff's icon on a tab with a video. The side panel opens.

To listen, the extension needs a Bluff account or a development test pass, and an API to talk to.

### Run the API

The API needs two keys and a PostgreSQL database. Copy the example file and add your Anthropic and ElevenLabs keys:

```
cp .env.example .env
```

`.env` is ignored by git. Never commit it.

The API also needs these settings in its environment: `PGHOST` and `PGDATABASE` for a PostgreSQL database (over TLS) with the migrations in [proxy/db/migrations](proxy/db/migrations) applied, `BLUFF_APP_DB_PASSWORD` for its `bluff_app` role, and `BLUFF_TEST_PASS` for a development test pass. The full list is at the top of [proxy/server.js](proxy/server.js). Then start it:

```
cd proxy
npm start
```

It listens on 127.0.0.1:8787. In the extension's options page, paste the test pass and switch on "Use the API on this Mac".

For the project's own set-up, `bash infra/api-local.sh` reads these settings from the cloud and starts the API. See [infra/README.md](infra/README.md).

## Project status

Bluff is not launched yet. Payments run in Stripe test mode only.

**Working now**

- The extension, with the side panel and the on-page B. It is loaded unpacked for now.
- The API, with email and password sign-in, usage limits and account deletion.
- The website at [callbluff.app](https://callbluff.app), including sign-up, account and billing pages.
- Each note can also show the point at its strongest and a question to ask.
- Beside the fallacies, notes on question dodging, claims or numbers given with no reason, loaded words, slogans, false urgency and bandwagon appeals.

**Built, behind a switch**

- The web app, which listens to a shared tab or the microphone, and practise mode, which gives notes on your own speech. Both are on for testing only.
- One more kind of note (a single story offered as proof) and an argument map. Each stays off until it is measured and approved.

**Not done yet**

- Phone capture of other apps' sound (Android playback capture and iPhone screen-capture audio). The core is tested, but the capture itself is not yet built on a phone.
- The Chrome Web Store listing and the phone store submissions.
- Launch pricing, and the legal review of the draft privacy policy and terms.
- Removing the development test pass before launch.
