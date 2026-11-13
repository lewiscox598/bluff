// Local proxy. Holds the API keys so the extension never sees them.
// It receives the audio frames, logs how they arrive, and relays them to ElevenLabs Scribe realtime,
// logging the transcript that comes back. Stable and committed text go to the fallacy analyser (analyser.js),
// and its flags are logged and sent back to the extension as JSON text messages. Audio is never written to disk, and sample data is never
// logged: only counts and a peak level. The key is never logged.
// Each flag's timeline from speech end to render is logged by latency.js.
// Start with: node --env-file=../.env server.js

import { createServer } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import { DEFAULT_RETRY_MS, MIN_INTERVAL_MS, analyse, createAnalyser } from './analyser.js';
import { createReadyText } from './stable-partials.js';
import { createScribeRelay } from './scribe-relay.js';
import { createLatencyLog } from './latency.js';

const HOST = '127.0.0.1';
const PORT = 8787;
const EXPECTED_BYTES_PER_SECOND = 32000; // 16 kHz, mono, 16-bit.
const SUMMARY_SECONDS = 60;

// https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
// VAD commits a segment after a pause, which suits continuous tab audio. The docs allow 0.192 to 3 s;
// 0.8 s commits at shorter pauses than the 1.5 s default (decision of 2026-11-08).
// include_timestamps adds word times to committed segments, which the latency log uses for speech end.
const VAD_SILENCE_SECONDS = 0.8;
const SCRIBE_URL = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime'
  + `?model_id=scribe_v2_realtime&audio_format=pcm_16000&commit_strategy=vad&vad_silence_threshold_secs=${VAD_SILENCE_SECONDS}&include_timestamps=true`;

// Settings (task P2-07d). Lewis owns their values; the defaults are the approved design, as of
// 2026-11-13: the 2 s cap, the retry after 2.5 s with no first token, no hold.
const setting = (name, fallback) => (process.env[name] === undefined || process.env[name] === '' ? fallback : Number(process.env[name]));
const INTERVAL_MS = setting('BLUFF_ANALYSER_INTERVAL_MS', MIN_INTERVAL_MS) || MIN_INTERVAL_MS; // Never 0: the cap stays.
const RETRY_AFTER_MS = setting('BLUFF_ANALYSER_RETRY_MS', DEFAULT_RETRY_MS);
const HOLD_MS = setting('BLUFF_READY_HOLD_MS', 0);
// Near-miss logging (task P2-08d): on by default for now; BLUFF_LOG_NEAR_MISSES=0 turns it off.
const LOG_NEAR_MISSES = setting('BLUFF_LOG_NEAR_MISSES', 1) !== 0;

function log(id, text) {
  console.log(`${new Date().toISOString()} [${id}] ${text}`);
}

// The Scribe side for one extension connection (scribe-relay.js, which also reconnects). Each
// partial's ready text (its complete sentences) and the whole partial go to onPartial, committed
// segments to onCommitted. The latency log sees every partial, ready text, commit and word time.
function relayToScribe(client, id, { onPartial, onCommitted, latency }) {
  let readyText = '';
  const readiness = createReadyText({ holdMs: HOLD_MS });
  return createScribeRelay({
    url: SCRIBE_URL,
    apiKey: process.env.ELEVENLABS_API_KEY,
    client,
    log: (text) => log(id, text),
    onPartial: (partial) => {
      log(id, `partial: ${partial}`);
      latency.partial(partial);
      // Ready as soon as a sentence ends in . ? or ! in the latest partial (task P2-07c). Scribe may
      // still revise it; the analyser retracts a flag whose quote later disappears.
      const text = readiness.update(partial);
      if (text !== readyText) { log(id, `ready: ${text}`); latency.stable(text); }
      readyText = text;
      onPartial(text, partial);
    },
    onCommitted: (text) => {
      log(id, `committed: ${text}`);
      latency.committed(text);
      readyText = '';
      readiness.reset();
      onCommitted(text);
    },
    onWords: (all, offsetSeconds) => {
      const words = all.filter((w) => w.type === 'word');
      if (words.length) log(id, `word times: ${words.length} words, ${(words[0].start + offsetSeconds).toFixed(2)} to ${(words.at(-1).end + offsetSeconds).toFixed(2)} s of audio`);
      latency.words(all, offsetSeconds);
    },
  });
}

// Any website can open a websocket to localhost, so binding to 127.0.0.1 is not enough to protect
// the keys. Only a chrome-extension:// origin may connect, and a missing Origin is refused.
function isAllowedOrigin(origin) {
  return typeof origin === 'string' && origin.startsWith('chrome-extension://');
}

// Largest absolute sample in a frame of 16-bit little-endian audio, from 0 to 1.
function peakOf(frame) {
  let peak = 0;
  for (let offset = 0; offset + 1 < frame.length; offset += 2) {
    peak = Math.max(peak, Math.abs(frame.readInt16LE(offset)));
  }
  return peak / 32768;
}

function newSummary() {
  return { seconds: [], bytes: 0, peak: 0, longestGapMs: 0, startedAt: 0 };
}

function logSummary(id, summary, label) {
  if (summary.seconds.length === 0) return;
  const elapsed = (performance.now() - summary.startedAt) / 1000;
  console.log(
    `[${id}] summary (${label}, ${elapsed.toFixed(1)} s): expected ${EXPECTED_BYTES_PER_SECOND} bytes/s, `
    + `actual ${Math.round(summary.bytes / elapsed)}, min ${Math.min(...summary.seconds)}, max ${Math.max(...summary.seconds)}, `
    + `longest gap ${summary.longestGapMs.toFixed(1)} ms, peak ${summary.peak.toFixed(4)}`,
  );
}

let nextConnectionId = 1;

function watchFrames(client, id, relay, latency) {
  let received = 0;
  let second = { frames: 0, bytes: 0, peak: 0 };
  let summary = newSummary();
  let lastFrameAt = 0;
  let timer = null;

  const closeSecond = () => {
    console.log(`[${id}] frames=${second.frames} bytes=${second.bytes} peak=${second.peak.toFixed(4)}`);
    summary.seconds.push(second.bytes);
    second = { frames: 0, bytes: 0, peak: 0 };
    if (summary.seconds.length === SUMMARY_SECONDS) {
      logSummary(id, summary, `${SUMMARY_SECONDS}-second`);
      summary = newSummary();
      summary.startedAt = performance.now();
    }
  };

  client.on('message', (frame, isBinary) => {
    if (!isBinary) return;
    latency.frameReceived(received, Date.now());
    received += 1;
    const now = performance.now();
    // The clock starts at the first frame, so connecting does not count as a gap.
    if (timer === null) {
      summary.startedAt = now;
      timer = setInterval(closeSecond, 1000);
    } else {
      summary.longestGapMs = Math.max(summary.longestGapMs, now - lastFrameAt);
    }
    lastFrameAt = now;

    const peak = peakOf(frame);
    second.frames += 1;
    second.bytes += frame.length;
    second.peak = Math.max(second.peak, peak);
    summary.bytes += frame.length;
    summary.peak = Math.max(summary.peak, peak);
    relay.push(frame);
  });

  client.on('close', () => {
    relay.close();
    clearInterval(timer);
    logSummary(id, summary, 'final part');
    console.log(`[${id}] Disconnected`);
  });
}

const server = createServer((request, response) => {
  response.writeHead(426, { 'Content-Type': 'text/plain' });
  response.end('Websocket connections only.\n');
});

const sockets = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  if (!isAllowedOrigin(request.headers.origin)) {
    console.log(`Refused connection from origin: ${request.headers.origin ?? '(none)'}`);
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }

  sockets.handleUpgrade(request, socket, head, (client) => {
    sockets.emit('connection', client, request);
  });
});

sockets.on('connection', (client, request) => {
  const id = nextConnectionId;
  nextConnectionId += 1;
  console.log(`[${id}] Connected: ${request.headers.origin}`);
  const latency = createLatencyLog({ log: (text) => log(id, text) });
  // Flags are logged and sent to the extension as JSON text, alongside the binary audio frames.
  // Each carries an id, so the extension can report back when it rendered, and remove it if the
  // analyser retracts it.
  const analyser = createAnalyser({
    onFlags: (flags, { callStart, callEnd }) => {
      flags.forEach((flag) => log(id, `flag: ${JSON.stringify(flag)}`));
      if (client.readyState !== WebSocket.OPEN) return;
      client.send(JSON.stringify({ type: 'flags', flags }));
      const flagSent = Date.now();
      flags.forEach((flag) => latency.flagSent(flag, { callStart, callEnd, flagSent }));
    },
    onRetract: (flag) => {
      latency.retracted(flag.id);
      if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ type: 'retract', id: flag.id }));
    },
    log: (text) => log(id, text),
    intervalMs: INTERVAL_MS,
    run: (input, options) => analyse(input, { ...options, retryAfterMs: RETRY_AFTER_MS, logNearMisses: LOG_NEAR_MISSES }),
  });
  // Text from the extension carries timings: when each audio frame was sent, and when each flag
  // was received and rendered in the page.
  client.on('message', (data, isBinary) => {
    if (isBinary) return;
    let message;
    try { message = JSON.parse(data); } catch { return log(id, 'the extension sent a message that is not JSON'); }
    if (message.type === 'frame') latency.frameSent(message.n, message.at);
    if (message.type === 'rendered') latency.rendered(message.id, message.receivedAt, message.renderedAt);
  });
  client.on('close', () => { analyser.close(); latency.close(); });
  watchFrames(client, id, relayToScribe(client, id, {
    onPartial: (text, whole) => analyser.setPartial(text, whole),
    onCommitted: (text) => analyser.addCommitted(text),
    latency,
  }), latency);
});

for (const name of ['ELEVENLABS_API_KEY', 'ANTHROPIC_API_KEY']) {
  if (!process.env[name]) {
    console.log(`${name} is not set. Start with: node --env-file=../.env server.js`);
    process.exit(1);
  }
}

server.listen(PORT, HOST, () => {
  console.log(`Listening on ${HOST}:${PORT}; analyser cap ${INTERVAL_MS} ms, retry ${RETRY_AFTER_MS ? `after ${RETRY_AFTER_MS} ms` : 'off'}, hold ${HOLD_MS ? `${HOLD_MS} ms` : 'off'}, near-miss logging ${LOG_NEAR_MISSES ? 'on' : 'off'}`);
});
