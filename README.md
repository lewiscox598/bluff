# Bluff

Bluff is a working name. This is the Stage 1 proof of concept: a Chrome extension and a local proxy that flag possible logical fallacies in the audio of the current tab. For now, clicking the extension's toolbar button captures the current tab and plays it back, with ON on the badge, and streams it to the proxy as 16 kHz mono PCM16. Clicking again stops. The proxy logs how the frames arrive, relays them to ElevenLabs Scribe realtime (`scribe_v2_realtime`, VAD commits) and logs the partial and committed transcript with timestamps. Each sentence feeds the fallacy analyser (Claude Haiku, `claude-haiku-5-5`) as soon as it ends in the partial transcript, at most once every 4 seconds, and its flags are logged and sent back to the extension, which shows them as callouts over the tab's video player (or the top right of the page if there is no video). Stopping capture clears them. The proxy never writes audio to disk and never logs a key. Scribe realtime is billed for every second of audio sent, silence included.

## Run the proxy

Needs Node 20 or later.

```
cd proxy
npm install
npm start
```

`npm start` runs `node --env-file=../.env server.js`, so `ELEVENLABS_API_KEY` must be set in `.env` (see Keys). It listens on 127.0.0.1:8787 and only accepts websocket connections from a `chrome-extension://` origin. If ElevenLabs closes the session while the extension is connected, the proxy logs it and opens a new session without dropping the extension; after three sessions in a row that fail to start, it closes the extension's socket. If the extension loses the proxy, the badge shows OFF.

`npm start` needs both `ELEVENLABS_API_KEY` and `ANTHROPIC_API_KEY` in `.env`.

Run the tests with `npm test`. They are silent and make no network calls.

The live analyser check makes two paid calls to Claude Haiku (about a tenth of a cent): `node --env-file=../.env check-analyser.live.js`.

## Soak run (task 8)

Lewis does not need the terminal. Claude Code starts the proxy for him, with its log written to a timestamped file in `~/bluff-soak-logs` (outside the repo; the log holds transcripts, so delete it once it has been reviewed), and prints the summary afterwards.

What Lewis does:

1. Mute the Mac.
2. Reload Bluff in `chrome://extensions`, so it is the latest version.
3. Once Claude Code says the proxy is running, open a live YouTube stream and click Bluff.
4. After at least 10 minutes, click Bluff again to stop, and tell Claude Code. It stops the proxy and prints the summary.

For reference, the commands it runs. Start:

```
cd ~/Desktop/bluff/proxy && mkdir -p ~/bluff-soak-logs && L=~/bluff-soak-logs/soak-$(date +%Y%m%d-%H%M%S).log && echo "Logging to $L" && node --env-file=../.env server.js > "$L" 2>&1
```

Summary of the newest log (audio continuity, connections, Scribe reconnects, analyser failures and blind time, flags, retractions and latency):

```
cd ~/Desktop/bluff/proxy && node soak-summary.js "$(ls -t ~/bluff-soak-logs/*.log | head -1)"
```

## Fallacy definitions

`docs/FALLACIES.md` defines the 12 fallacies Bluff can flag, with conditions, lookalikes that must not be flagged, and sources. The analyser builds its prompt from that file, so edit the definitions there.

## Load the extension

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose Load unpacked and select the `extension` folder.

## Keys

Copy `.env.example` to `.env` at the repo root and fill it in. `.env` is ignored by git. Never commit it.
