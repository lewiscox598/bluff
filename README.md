# Bluff

Bluff is a working name. This is the Stage 1 proof of concept: a Chrome extension and a local proxy that flag possible logical fallacies in the audio of the current tab. For now, clicking the extension's toolbar button captures the current tab and plays it back, with ON on the badge, and streams it to the proxy as 16 kHz mono PCM16. Clicking again stops. The proxy logs how the frames arrive, relays them to ElevenLabs Scribe realtime (`scribe_v2_realtime`, VAD commits) and logs the partial and committed transcript with timestamps. Each sentence feeds the fallacy analyser (Claude Haiku, `claude-haiku-5-5`) as soon as it ends in the partial transcript, at most once every 4 seconds, and its flags are logged and sent back to the extension, which shows them as callouts over the tab's video player (or the top right of the page if there is no video). Stopping capture clears them. The proxy never writes audio to disk and never logs a key. Scribe realtime is billed for every second of audio sent, silence included.

## Run the API locally

Since Phase 3 task 5 the proxy is the Bluff API, and it needs the database and the test pass, which live in Azure. Start it with `bash infra/api-local.sh`, signed in to Azure, from the repo root.
- **Secrets.** It reads the test pass and the database password from Key Vault into the API's own environment, and the two vendor keys from `.env`.
- **What it accepts.** It listens on 127.0.0.1:8787 and accepts only the Bluff extension (its fixed ID), and only after the extension sends the test pass as its first message and the test user's subscription is active. Refusals close the connection with a reason, which shows on the badge's tooltip.
- **Logs.** They hold no transcript or quote text. For local debugging only, `BLUFF_DEBUG_TRANSCRIPTS=1 bash infra/api-local.sh` turns the Phase 2 text logging back on. The soak summary needs this mode, because it reads the flag lines.
- **Scribe sessions.** If ElevenLabs closes the session while the extension is connected, the API opens a new session without dropping the extension. After three sessions in a row that fail to start, it closes the extension's socket.

Run the offline tests with `npm test` in `proxy/`. They are silent and make no network calls. The live database tests run through `bash infra/db.sh test bluff_test` (see `infra/README.md`).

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
