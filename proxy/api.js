// The Bluff API's front door (plan task 5). A websocket is accepted only from the Bluff extension, and
// nothing reaches Scribe or Claude until the first message is a valid {type:'auth', pass} and the user
// is entitled. Until the sign-in provider is decided (plan task 2), the pass is the test pass, which maps
// to one fixed test user; the production build removes it at the launch gate.
//
// Refusals close the socket with a code in the 4000s and a short reason, which the extension shows.
import crypto from 'node:crypto';
import { createServer } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';

export const EXTENSION_ORIGIN = 'chrome-extension://ijmnaofgeenpabmhgglmpcibjnepacgf';
export const TEST_USER_ID = '00000000-0000-4000-8000-000000000001';
export const MAX_MESSAGE_BYTES = 16 * 1024; // A 100 ms audio frame is 3,200 bytes; ws closes anything larger with 1009.

export const REFUSALS = {
  authRequired: [4401, 'auth required'],
  wrongPass: [4403, 'wrong pass'],
  rateLimited: [4429, 'too many attempts'],
  notEntitled: [4402, 'no active subscription'],
  notConfigured: [4503, 'test pass not configured'],
  checkFailed: [4500, 'entitlement check failed'],
  badMessage: [4400, 'unexpected message'],
};

// Constant-time comparison: both sides are hashed to equal-length digests first, so neither the content
// nor the length of the real pass leaks through timing.
export function passMatches(expected, candidate) {
  if (typeof expected !== 'string' || expected === '' || typeof candidate !== 'string') return false;
  const digest = (value) => crypto.createHash('sha256').update(value, 'utf8').digest();
  return crypto.timingSafeEqual(digest(expected), digest(candidate));
}

// Wrong passes per IP address: after `max` within `windowMs`, that address is refused until the window
// passes. In memory, which is right for one instance (plan, security item 5).
export function createRateLimiter({ max = 5, windowMs = 10 * 60 * 1000, now = Date.now } = {}) {
  const failures = new Map();
  const recent = (ip) => (failures.get(ip) ?? []).filter((at) => now() - at < windowMs);
  return {
    blocked: (ip) => recent(ip).length >= max,
    fail(ip) { failures.set(ip, [...recent(ip), now()]); },
  };
}

// testPass: the configured pass, or empty (then every connection is refused).
// isEntitled(userId): resolves true or false from the database; a throw refuses with checkFailed.
// startSession(client, id): starts Scribe and the analyser; returns { onAudio, onText, close }.
export function createApi({
  testPass, isEntitled, startSession, log = console.log,
  authTimeoutMs = 5000, limiter = createRateLimiter(), origin = EXTENSION_ORIGIN,
}) {
  let nextId = 1;
  const server = createServer((request, response) => {
    response.writeHead(426, { 'Content-Type': 'text/plain' });
    response.end('Websocket connections only.\n');
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  // Any website can open a websocket, so only the Bluff extension's exact origin may connect.
  server.on('upgrade', (request, socket, head) => {
    if (request.headers.origin !== origin) {
      log(`Refused connection from origin: ${request.headers.origin ?? '(none)'}`);
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (client) => sockets.emit('connection', client, request));
  });

  sockets.on('connection', (client, request) => {
    const id = nextId;
    nextId += 1;
    const ip = request.socket.remoteAddress;
    const refuse = ([code, reason]) => {
      log(`[${id}] refused: ${reason}`);
      if (client.readyState === WebSocket.OPEN) client.close(code, reason);
    };
    log(`[${id}] Connected`);
    if (!testPass) return refuse(REFUSALS.notConfigured);
    if (limiter.blocked(ip)) return refuse(REFUSALS.rateLimited);

    let state = 'waiting'; // waiting -> checking -> live, or closed
    let session = null;
    const timer = setTimeout(() => { if (state === 'waiting') { state = 'closed'; refuse(REFUSALS.authRequired); } }, authTimeoutMs);

    client.on('message', async (data, isBinary) => {
      if (state === 'closed') return;
      if (state === 'live') {
        if (isBinary) {
          if (data.length % 2 !== 0) { state = 'closed'; return refuse(REFUSALS.badMessage); } // 16-bit samples only
          return session.onAudio(data);
        }
        let message;
        try { message = JSON.parse(data); } catch { message = null; }
        if (!message || !['frame', 'rendered'].includes(message.type)) { state = 'closed'; return refuse(REFUSALS.badMessage); }
        return session.onText(message);
      }
      // Anything that arrives while the subscription is being checked is dropped, not relayed.
      if (state === 'checking') return;

      // The first message: it must be {type:'auth', pass}.
      clearTimeout(timer);
      state = 'checking';
      let message = null;
      if (!isBinary) { try { message = JSON.parse(data); } catch { message = null; } }
      if (message?.type !== 'auth') { state = 'closed'; return refuse(REFUSALS.authRequired); }
      if (!passMatches(testPass, message.pass)) {
        limiter.fail(ip);
        state = 'closed';
        return refuse(limiter.blocked(ip) ? REFUSALS.rateLimited : REFUSALS.wrongPass);
      }
      let entitled;
      try { entitled = await isEntitled(TEST_USER_ID); } catch (error) {
        log(`[${id}] entitlement check failed: ${error.message}`);
        state = 'closed';
        return refuse(REFUSALS.checkFailed);
      }
      if (state === 'closed' || client.readyState !== WebSocket.OPEN) return;
      if (!entitled) { state = 'closed'; return refuse(REFUSALS.notEntitled); }
      log(`[${id}] authenticated: test user, entitled`);
      session = startSession(client, id);
      state = 'live';
      client.send(JSON.stringify({ type: 'ready' }));
    });

    // ws reports an oversized message (and closes with 1009) as an error on the socket. It must be
    // handled here, or it would crash the process.
    client.on('error', (error) => log(`[${id}] socket error: ${error.message}`));
    client.on('close', () => {
      clearTimeout(timer);
      state = 'closed';
      session?.close();
    });
  });

  return server;
}
