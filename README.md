# Bluff

Bluff is a working name. This is the Stage 1 proof of concept: a Chrome extension and a local proxy that flag possible logical fallacies in the audio of the current tab. For now, clicking the extension's toolbar button captures the current tab and plays it back, with ON on the badge, and clicking again stops. Nothing is sent to the proxy yet, and it makes no API calls.

## Run the proxy

Needs Node 20 or later.

```
cd proxy
npm install
npm start
```

It listens on 127.0.0.1:8787 and only accepts websocket connections from a `chrome-extension://` origin.

## Load the extension

1. Open `chrome://extensions` and turn on Developer mode.
2. Choose Load unpacked and select the `extension` folder.

## Keys

Copy `.env.example` to `.env` at the repo root and fill it in. `.env` is ignored by git. Never commit it.
