# Bluff

Bluff is a working name. This is the Stage 1 proof of concept: a Chrome extension and a local proxy that flag possible logical fallacies in the audio of the current tab. For now, clicking the extension's toolbar button captures the current tab and plays it back, with ON on the badge, and streams it to the proxy as 16 kHz mono PCM16. Clicking again stops. The proxy logs how the frames arrive, relays them to ElevenLabs Scribe realtime (`scribe_v2_realtime`, VAD commits) and logs the partial and committed transcript with timestamps. It never writes audio to disk and never logs the key. Scribe realtime is billed for every second of audio sent, silence included.

## Run the proxy

Needs Node 20 or later.

```
cd proxy
npm install
npm start
```

`npm start` runs `node --env-file=../.env server.js`, so `ELEVENLABS_API_KEY` must be set in `.env` (see Keys). It listens on 127.0.0.1:8787 and only accepts websocket connections from a `chrome-extension://` origin. If ElevenLabs closes the session or returns an error, the proxy logs it and closes the extension's socket. It does not reconnect.

Run the downsampler tests with `npm test`. They are silent.

## Load the extension

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose Load unpacked and select the `extension` folder.

## Keys

Copy `.env.example` to `.env` at the repo root and fill it in. `.env` is ignored by git. Never commit it.
