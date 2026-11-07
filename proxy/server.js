// Local proxy. Holds the API keys so the extension never sees them.
// For now it receives the audio frames and logs how they arrive. Audio is never written to disk,
// and sample data is never logged: only counts and a peak level.

import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';

const HOST = '127.0.0.1';
const PORT = 8787;
const EXPECTED_BYTES_PER_SECOND = 32000; // 16 kHz, mono, 16-bit.
const SUMMARY_SECONDS = 60;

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

function watchFrames(client, id) {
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
  });

  client.on('close', () => {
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
  watchFrames(client, id);
});

server.listen(PORT, HOST, () => {
  console.log(`Listening on ${HOST}:${PORT}`);
});
