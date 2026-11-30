// The Bluff API's front door (plan task 5). A websocket is accepted only from the Bluff extension, and
// nothing reaches Scribe or Claude until the first message is a valid {type:'auth', pass} and the user
// is entitled. Until the sign-in provider is decided (plan task 2), the pass is the test pass, which maps
// to one fixed test user; the production build removes it at the launch gate.
//
// Refusals close the socket with a code in the 4000s and a short reason, which the extension shows.
//
// Limits (plan task 6, security item 8): one live session per account, a monthly usage cap, a maximum
// session length and a maximum number of open Scribe sessions. Usage, entitlement and the cap are checked
// before Scribe opens and again every minute while listening; see limits.js for how usage is counted.
//
// Consent (plan task 11, security item 7): after the pass and the checks, the API answers
// {type:'ready', consent:{version, recorded}}. If the user has not accepted the current notice version,
// no Scribe session opens: the client must send {type:'consent', version} (the popup's "I understand"),
// which is recorded in consents, and the API then answers ready again with recorded: true. Audio before
// that closes with 4412, and so does any other version. Audio is accepted only after ready says recorded.
//
// Sign-in (task P3-14): {type:'auth', token} carries an External ID access token, checked by token.js. The
// user is found or created from its object ID (sign_in_user, migration 005), and everything after that is
// as for the test pass. A live or review connection must send a fresh {type:'auth', token} for the same user
// before the token expires, or it is closed (4401 token expired). The test pass, {type:'auth', pass}, stays
// as a development route to the fixed test user until the launch gate, and is refused when none is set.
//
// Practise (task P4-21): {type:'auth', token, mode:'practise'} from the website's origin (siteOrigin, set by
// BLUFF_SITE_ORIGIN) is a listening connection on the person's own microphone. It needs a token (never the
// test pass), has its own consent version (PRACTISE_CONSENT_VERSION), uses the analyser's practice prompt and
// practice-worded explanations, and counts towards the same monthly cap. The website's origin may open only
// this mode, unless the web app is on (task P4-09, BLUFF_WEBAPP=on, createApi's webapp): then it may also open
// listening and review connections, still by token only. The extension's origin is unchanged in every way.
//
// The microphone (task P4-10): {type:'auth', token, source:'mic'} from the website, on a listening connection
// only, is the web app's microphone fallback; it needs its own notice (MIC_CONSENT_VERSION), never the tab one.
//
// The phone app (task P4-14): a native app sends no Origin header. With the phone switch on (createApi's phone,
// BLUFF_PHONE=on) a connection with no Origin is accepted, and may only listen or review, by token (never the
// test pass), with the phone's own notice (PHONE_CONSENT_VERSION). A browser always sends an Origin on a
// websocket, so this admits no website; a script could already claim any Origin, so the token is the check.
// Off (the default), a connection with no Origin is refused as before.
//
// Review (task P3-12b): {type:'auth', pass, mode:'review'} opens a review connection instead, for the side
// panel's explanations and questions (review.js). It passes the same pass, entitlement and consent checks
// but opens no Scribe session, counts no listening time and does not hold the account's one listening
// session. A listening connection may also ask for explanations, for the on-page B. Nothing is stored.
import crypto from 'node:crypto';
import { createServer } from 'node:http';
import WebSocket, { WebSocketServer } from 'ws';
import { CONSENT_VERSION, MIC_CONSENT_VERSION, PHONE_CONSENT_VERSION, PRACTISE_CONSENT_VERSION } from './consent-version.js';
import { DEFAULT_LIMITS, createMeter, createSessionCounter, periodStart } from './limits.js';
import { REVIEW_ERRORS, createCallBudget, createReview } from './review.js';
import { CLOCK_SKEW_SECONDS, TokenError } from './token.js';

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
  capReached: [4408, 'Monthly listening limit reached'],
  alreadyListening: [4409, 'Bluff is already listening in another tab'],
  sessionTooLong: [4410, 'Session time limit reached'],
  busy: [4529, 'Bluff is busy, try again shortly'],
  consentRequired: [4412, 'consent required'],
  consentVersion: [4412, 'consent version not current'],
  consentFailed: [4500, 'consent could not be recorded'],
  // Sign-in (task P3-14). 4401 and 4403 keep their meanings: sign in again, and not accepted.
  tokenExpired: [4401, 'token expired'],
  invalidToken: [4403, 'invalid token'],
  signInNotConfigured: [4503, 'sign-in not configured'],
  accountDeleted: [4403, 'account deleted'],
  // Sent as {type:'review-error', code, reason} for one request; the connection stays open (review.js).
  noQuestionsLeft: REVIEW_ERRORS.noQuestionsLeft,
  reviewBusy: REVIEW_ERRORS.busy,
  reviewFailed: REVIEW_ERRORS.failed,
};

// The website's origins from BLUFF_SITE_ORIGIN: https origins with nothing after the host, separated by
// commas (task P4-07: https://callbluff.app and, while it still serves, the old azurewebsites.net address),
// or none at all. Anything else stops the API at start, so a typo cannot quietly let another site connect.
export function siteOrigin(value) {
  if (value === undefined || value === '') return null;
  return value.split(',').map((one) => {
    let url;
    try { url = new URL(one); } catch { url = null; }
    if (!url || url.protocol !== 'https:' || url.origin !== one) throw new Error(`BLUFF_SITE_ORIGIN must be https origins (the scheme and host, nothing after), separated by commas, not "${value}".`);
    return url.origin;
  });
}

// Constant-time comparison: both sides are hashed to equal-length digests first, so neither the content
// nor the length of the real pass leaks through timing.
export function passMatches(expected, candidate) {
  if (typeof expected !== 'string' || expected === '' || typeof candidate !== 'string') return false;
  const digest = (value) => crypto.createHash('sha256').update(value, 'utf8').digest();
  return crypto.timingSafeEqual(digest(expected), digest(candidate));
}

// Wrong passes per IP address: after `max` within `windowMs`, that address is refused until the window
// passes. In memory, which is right for one instance (plan, security item 5).
// An address is forgotten once it has no failure inside the window: when it is next checked, and in any
// case by a timer `windowMs` after its last failure, so no address is kept longer than that (the privacy
// policy says so). size() is for the test only.
export function createRateLimiter({ max = 5, windowMs = 10 * 60 * 1000, now = Date.now } = {}) {
  const failures = new Map();
  const timers = new Map();
  const forget = (ip) => { failures.delete(ip); clearTimeout(timers.get(ip)); timers.delete(ip); };
  const recent = (ip) => {
    const kept = (failures.get(ip) ?? []).filter((at) => now() - at < windowMs);
    if (kept.length === 0 && failures.has(ip)) forget(ip);
    return kept;
  };
  return {
    blocked: (ip) => recent(ip).length >= max,
    fail(ip) {
      failures.set(ip, [...recent(ip), now()]);
      clearTimeout(timers.get(ip));
      const timer = setTimeout(() => forget(ip), windowMs);
      timer.unref?.();
      timers.set(ip, timer);
    },
    size: () => failures.size,
  };
}

// The address to rate-limit by. Behind App Service (trustProxy), the front end appends the address it saw
// to X-Forwarded-For, so only the rightmost entry is trustworthy; anything to its left came from the
// client and is ignored. Without trustProxy the header is ignored entirely. Ports are dropped:
// '1.2.3.4:5678' and '[2001:db8::1]:5678' become '1.2.3.4' and '2001:db8::1'.
export function clientAddress(request, trustProxy) {
  if (trustProxy) {
    const header = [request.headers['x-forwarded-for']].flat().filter(Boolean).join(',');
    const last = header.split(',').map((entry) => entry.trim()).filter(Boolean).at(-1);
    if (last) {
      const bracketed = last.match(/^\[([^\]]+)\](?::\d+)?$/);
      if (bracketed) return bracketed[1];
      return /^[^:]+:\d+$/.test(last) ? last.slice(0, last.lastIndexOf(':')) : last;
    }
  }
  return request.socket.remoteAddress;
}

// testPass: the configured pass, or empty (then every connection is refused).
// isEntitled(userId): resolves true or false from the database; a throw refuses with checkFailed.
// usage: { secondsUsed(userId, period), add(userId, period, seconds) }, the `usage` table as bluff_app.
// consent: { has(userId, version), record(userId, version) }, the `consents` table as bluff_app.
// consentTimeoutMs: how long a connection may wait for consent before it is closed (4412).
// billingPeriod(userId): the start date ('YYYY-MM-DD') of the user's Stripe billing period, or null; the
//   usage period is that, or else the UTC calendar month.
// http(request, response): extra plain-HTTP routes (billing.js); resolves true if it handled the request.
// startSession(client, id, { onForwarded, userId }): starts Scribe and the analyser and returns
//   { onAudio, onText, close }; it calls onForwarded(bytes, audible) for each frame actually sent to Scribe,
//   and only audible time (limits.js SILENCE_PEAK) counts towards the cap.
// verifyToken(token): resolves { subject, expiresAt } or rejects with a TokenError (token.js); null turns
//   sign-in off. users.forSubject(subject): the user's ID for a verified subject (db/connect.js signInUser).
// review: { explainFn, answerFn } replace the Claude calls in tests. callBudget: model calls per account
//   per hour, shared by every connection (review.js).
// build: a short, non-secret build ID shown by /healthz, so deploy.sh can tell the new code is running.
// trustProxy: take the client address from X-Forwarded-For as above (BLUFF_TRUST_PROXY=1 on App Service).
// limits: overrides for DEFAULT_LIMITS. sessionSlots: the open-session counter (made from maxSessions by
// default). now: the clock, for the usage period.
export function createApi({
  testPass, isEntitled, usage, consent, startSession, log = console.log,
  authTimeoutMs = 5000, consentTimeoutMs = 30000, limiter = createRateLimiter(), origin = EXTENSION_ORIGIN, siteOrigin: site = null, webapp = false, phone = false,
  limits = {}, sessionSlots, now = Date.now, trustProxy = false, build = 'dev',
  billingPeriod = async () => null, http = async () => false, review = {}, callBudget = createCallBudget(),
  verifyToken = null, users = null,
}) {
  if (typeof usage?.secondsUsed !== 'function' || typeof usage?.add !== 'function') {
    throw new Error('createApi needs usage.secondsUsed and usage.add.');
  }
  if (typeof consent?.has !== 'function' || typeof consent?.record !== 'function') {
    throw new Error('createApi needs consent.has and consent.record.');
  }
  const { capSeconds, maxSessions, maxSessionSeconds, checkIntervalMs } = { ...DEFAULT_LIMITS, ...limits };
  const listening = new Map(); // user ID -> the connection that holds that account's one session
  const slots = sessionSlots ?? createSessionCounter(maxSessions); // each open session has a Scribe connection
  let nextId = 1;
  // Plain HTTP: a fixed health answer with the build ID for deploy.sh (nothing secret, no database call),
  // and 426 otherwise.
  const server = createServer(async (request, response) => {
    if (await http(request, response)) return;
    if (request.method === 'GET' && request.url === '/healthz') {
      response.writeHead(200, { 'Content-Type': 'text/plain' });
      response.end(`ok ${build}\n`);
      return;
    }
    response.writeHead(426, { 'Content-Type': 'text/plain' });
    response.end('Websocket connections only.\n');
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  // Any website can open a websocket, so only the Bluff extension's exact origin may connect, and the
  // website's own origin when it is set (practise mode only, below), and no Origin at all when the phone app
  // is on.
  server.on('upgrade', (request, socket, head) => {
    const allowed = request.headers.origin === origin || (site && site.includes(request.headers.origin)) || (phone && request.headers.origin === undefined);
    if (!allowed) {
      log(`Refused connection from origin: ${request.headers.origin ?? '(none)'}`);
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (client) => sockets.emit('connection', client, request));
  });

  // Entitlement, the current usage period and its usage.
  async function standing(userId) {
    const [entitled, billing] = await Promise.all([isEntitled(userId), billingPeriod(userId)]);
    const period = billing ?? periodStart(now());
    return [entitled, await usage.secondsUsed(userId, period), period];
  }

  sockets.on('connection', (client, request) => {
    const id = nextId;
    nextId += 1;
    const ip = clientAddress(request, trustProxy);
    const refuse = ([code, reason]) => {
      log(`[${id}] refused: ${reason}`);
      if (client.readyState === WebSocket.OPEN) client.close(code, reason);
    };
    log(`[${id}] Connected`);
    if (limiter.blocked(ip)) return refuse(REFUSALS.rateLimited);

    const fromSite = Boolean(site) && site.includes(request.headers.origin);
    const fromPhone = phone && request.headers.origin === undefined;
    let practise = false; // a practise connection (task P4-21)
    let consentVersion = CONSENT_VERSION;
    let state = 'waiting'; // waiting -> checking -> live, or checking -> consent -> recording -> live, or checking -> review; or closed
    let userId = null; // set once this connection holds the account's one session
    let session = null;
    let reviewer = null; // explanations (and on a review connection, questions)
    let meter = null;
    let usedSeconds = 0; // this period's usage as last read, plus what this session has written since
    let period = null; // the usage period, as last read
    let checkTimer = null;
    let lengthTimer = null;
    let consentTimer = null;
    let tokenTimer = null; // a signed-in connection closes when its token expires, unless renewed
    let byToken = false;
    let checking = false;
    let answeredPing = true;
    const timer = setTimeout(() => { if (state === 'waiting') { state = 'closed'; refuse(REFUSALS.authRequired); } }, authTimeoutMs);
    const end = (refusal) => { if (state === 'closed') return; state = 'closed'; refuse(refusal); };

    // Checks a token and gives the user it names, or the refusal. Logs only the outcome's class.
    async function userFromToken(token) {
      if (!verifyToken || !users) return { refusal: REFUSALS.signInNotConfigured };
      let verified;
      try {
        verified = await verifyToken(token);
      } catch (error) {
        const reason = error instanceof TokenError ? error.reason : 'unexpected';
        log(`[${id}] token: refused (${reason})`);
        if (reason !== 'keys' && reason !== 'unexpected') limiter.fail(ip);
        return { refusal: reason === 'expired' ? REFUSALS.tokenExpired : reason === 'keys' ? REFUSALS.checkFailed : REFUSALS.invalidToken };
      }
      try {
        return { user: await users.forSubject(verified.subject), expiresAt: verified.expiresAt };
      } catch (error) {
        // A deleted account whose sign-in account is not removed yet (migration 006): refused, not re-created.
        if (error?.message === 'account deleted') {
          log(`[${id}] token: refused (account deleted)`);
          return { refusal: REFUSALS.accountDeleted };
        }
        log(`[${id}] token: user lookup failed: ${error.constructor?.name ?? 'Error'}`);
        return { refusal: REFUSALS.checkFailed };
      }
    }

    // Closes the connection when the token expires (with the same clock skew the check allows).
    function expireAt(expiresAt) {
      clearTimeout(tokenTimer);
      tokenTimer = setTimeout(() => end(REFUSALS.tokenExpired), Math.max(0, expiresAt + CLOCK_SKEW_SECONDS * 1000 - now()));
      tokenTimer.unref?.();
    }

    // A fresh token on a live or review connection: it must name the same user.
    async function renew(token) {
      const result = await userFromToken(token);
      if (state === 'closed') return;
      if (result.refusal) return end(result.refusal);
      if (result.user !== userId) { log(`[${id}] token: refused (another user)`); return end(REFUSALS.invalidToken); }
      expireAt(result.expiresAt);
      log(`[${id}] token: renewed`);
    }
    const overCap = () => usedSeconds + meter.pendingSeconds >= capSeconds;

    // Counted as Scribe receives it; crossing the cap closes at once, not at the next check.
    const onForwarded = (bytes, audible = true) => {
      meter.count(bytes, audible);
      if (state === 'live' && overCap()) end(REFUSALS.capReached);
    };

    // Every checkIntervalMs while listening: write usage, then re-read entitlement and usage. A ping each
    // time finds a socket that has silently gone (for example, the laptop slept), so a dead connection
    // cannot hold the account's one session for long.
    async function check() {
      if (state !== 'live' || checking) return;
      if (!answeredPing) { log(`[${id}] no answer to the last ping: ending the connection`); client.terminate(); return; }
      answeredPing = false;
      client.ping();
      checking = true;
      try {
        try { usedSeconds += await meter.flush(); } catch (error) { log(`[${id}] usage write failed, kept for the next one: ${error.message}`); }
        let entitled;
        let used;
        try { [entitled, used, period] = await standing(userId); } catch (error) {
          log(`[${id}] entitlement check failed: ${error.message}`);
          return end(REFUSALS.checkFailed);
        }
        if (state !== 'live') return;
        if (!entitled) return end(REFUSALS.notEntitled);
        usedSeconds = used;
        if (overCap()) end(REFUSALS.capReached);
      } finally {
        checking = false;
      }
    }

    // The checks have passed and consent for the current version is recorded: open Scribe and listen.
    function goLive() {
      if (state === 'closed' || client.readyState !== WebSocket.OPEN) return;
      if (!slots.tryOpen()) { state = 'closed'; return refuse(REFUSALS.busy); }
      meter = createMeter({ userId, add: usage.add, period: () => period });
      session = startSession(client, id, { onForwarded, userId, practise });
      state = 'live';
      checkTimer = setInterval(check, checkIntervalMs);
      lengthTimer = setTimeout(() => end(REFUSALS.sessionTooLong), maxSessionSeconds * 1000);
      reviewer = makeReviewer(false);
      client.send(JSON.stringify({ type: 'ready', consent: { version: consentVersion, recorded: true } }));
    }

    function makeReviewer(canAsk) {
      const send = (message) => { if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(message)); };
      return createReview({ userId, id, send, budget: callBudget, canAsk, log, ...review, practise });
    }

    const parse = (data, isBinary) => {
      if (isBinary) return null;
      try { return JSON.parse(data); } catch { return null; }
    };

    client.on('message', async (data, isBinary) => {
      if (state === 'closed') return;
      if (state === 'live') {
        if (isBinary) {
          if (data.length % 2 !== 0) return end(REFUSALS.badMessage); // 16-bit samples only
          return session.onAudio(data);
        }
        const message = parse(data, false);
        // A repeated consent for the current version is harmless; any other version is refused.
        if (message?.type === 'consent') return message.version === consentVersion ? undefined : end(REFUSALS.consentVersion);
        if (message?.type === 'explain') return reviewer.handle(message) ? undefined : end(REFUSALS.badMessage);
        if (message?.type === 'auth' && byToken && typeof message.token === 'string') return renew(message.token);
        if (!message || !['frame', 'rendered'].includes(message.type)) return end(REFUSALS.badMessage);
        return session.onText(message);
      }
      // A review connection takes explanation and question requests only.
      if (state === 'review') {
        const message = parse(data, isBinary);
        if (message?.type === 'auth' && byToken && typeof message.token === 'string') return renew(message.token);
        if (!message || !['explain', 'ask', 'map'].includes(message.type) || !reviewer.handle(message)) return end(REFUSALS.badMessage);
        return undefined;
      }
      // Waiting for consent: nothing reaches Scribe, which is not open yet. Audio is refused.
      if (state === 'consent' || state === 'recording') {
        if (isBinary) return end(REFUSALS.consentRequired);
        const message = parse(data, false);
        if (message?.type !== 'consent') return end(REFUSALS.badMessage);
        if (state === 'recording') return; // a repeat while the first is being written
        if (message.version !== consentVersion) return end(REFUSALS.consentVersion);
        state = 'recording';
        clearTimeout(consentTimer);
        try { await consent.record(userId, consentVersion); } catch (error) {
          log(`[${id}] consent write failed: ${error.message}`);
          return end(REFUSALS.consentFailed);
        }
        if (state !== 'recording') return;
        log(`[${id}] consent recorded: version ${consentVersion}`);
        return goLive();
      }
      // Anything that arrives while the subscription is being checked is dropped, not relayed.
      if (state === 'checking') return;

      // The first message: it must be {type:'auth', token} or, in development, {type:'auth', pass}.
      clearTimeout(timer);
      state = 'checking';
      const message = parse(data, isBinary);
      if (message?.type !== 'auth') { state = 'closed'; return refuse(REFUSALS.authRequired); }
      let who;
      if (typeof message.token === 'string') {
        const result = await userFromToken(message.token);
        if (state === 'closed' || client.readyState !== WebSocket.OPEN) return;
        if (result.refusal) { state = 'closed'; return refuse(limiter.blocked(ip) ? REFUSALS.rateLimited : result.refusal); }
        who = result.user;
        byToken = true;
        expireAt(result.expiresAt);
        log(`[${id}] token: ok`);
      } else {
        // The test pass is a development route for the extension only, never from the website or the phone.
        if (fromSite || fromPhone) { state = 'closed'; return refuse(REFUSALS.authRequired); }
        if (!testPass) { state = 'closed'; return refuse(REFUSALS.notConfigured); }
        if (!passMatches(testPass, message.pass)) {
          limiter.fail(ip);
          state = 'closed';
          return refuse(limiter.blocked(ip) ? REFUSALS.rateLimited : REFUSALS.wrongPass);
        }
        who = TEST_USER_ID;
      }
      const whoLabel = byToken ? 'signed-in user' : 'test user';
      // A practise connection only from the website; from the website, only practise, unless the web app is on.
      if (message.mode === 'practise' && !fromSite) { state = 'closed'; return refuse(REFUSALS.badMessage); }
      if (fromSite && message.mode !== 'practise' && !webapp) { state = 'closed'; return refuse(REFUSALS.badMessage); }
      if (message.mode === 'practise') { practise = true; consentVersion = PRACTISE_CONSENT_VERSION; }
      // The microphone: only from the website, only listening, and with its own notice.
      if (message.source !== undefined) {
        if (message.source !== 'mic' || !fromSite || message.mode !== undefined) { state = 'closed'; return refuse(REFUSALS.badMessage); }
        consentVersion = MIC_CONSENT_VERSION;
      }
      if (fromPhone) consentVersion = PHONE_CONSENT_VERSION;
      if (message.mode === 'review') return startReview(who, whoLabel);
      // One session per account: the first connection keeps it, and is held from here, so two sockets
      // that authenticate at the same moment cannot both get through the checks below.
      if (listening.has(who)) { state = 'closed'; return refuse(REFUSALS.alreadyListening); }
      userId = who;
      listening.set(userId, id);
      let entitled;
      let used;
      try { [entitled, used, period] = await standing(userId); } catch (error) {
        log(`[${id}] entitlement check failed: ${error.message}`);
        state = 'closed';
        return refuse(REFUSALS.checkFailed);
      }
      if (state === 'closed' || client.readyState !== WebSocket.OPEN) return;
      if (!entitled) { state = 'closed'; return refuse(REFUSALS.notEntitled); }
      if (used >= capSeconds) { state = 'closed'; return refuse(REFUSALS.capReached); }
      let consented;
      try { consented = await consent.has(userId, consentVersion); } catch (error) {
        log(`[${id}] consent check failed: ${error.message}`);
        state = 'closed';
        return refuse(REFUSALS.checkFailed);
      }
      if (state === 'closed' || client.readyState !== WebSocket.OPEN) return;
      log(`[${id}] authenticated: ${whoLabel}${practise ? ' (practise)' : ''}, entitled, ${used} s used in the period from ${period}`);
      usedSeconds = used;
      if (consented) return goLive();
      log(`[${id}] consent for version ${consentVersion} not recorded yet`);
      state = 'consent';
      consentTimer = setTimeout(() => end(REFUSALS.consentRequired), consentTimeoutMs);
      client.send(JSON.stringify({ type: 'ready', consent: { version: consentVersion, recorded: false } }));
    });

    // A review connection: the same entitlement and consent checks, then explanations and questions only.
    // No Scribe session, no listening time, and the account's listening session is not held.
    async function startReview(who, whoLabel) {
      // userId is not added to `listening`, so this connection never holds the listening session.
      userId = who;
      const reviewUser = userId;
      let entitled;
      let consented;
      try {
        entitled = await isEntitled(reviewUser);
        // The phone reviews under its own notice; the extension and the website under the tab one, as before.
        consented = entitled && await consent.has(reviewUser, fromPhone ? PHONE_CONSENT_VERSION : CONSENT_VERSION);
      } catch (error) {
        log(`[${id}] review check failed: ${error.message}`);
        state = 'closed';
        return refuse(REFUSALS.checkFailed);
      }
      if (state === 'closed' || client.readyState !== WebSocket.OPEN) return undefined;
      if (!entitled) { state = 'closed'; return refuse(REFUSALS.notEntitled); }
      if (!consented) { state = 'closed'; return refuse(REFUSALS.consentRequired); }
      reviewer = makeReviewer(true);
      state = 'review';
      lengthTimer = setTimeout(() => end(REFUSALS.sessionTooLong), maxSessionSeconds * 1000);
      log(`[${id}] review connection: ${whoLabel}, entitled`);
      return client.send(JSON.stringify({ type: 'ready', mode: 'review', questionsLeft: reviewer.questionsLeft }));
    }

    client.on('pong', () => { answeredPing = true; });
    // ws reports an oversized message (and closes with 1009) as an error on the socket. It must be
    // handled here, or it would crash the process.
    client.on('error', (error) => log(`[${id}] socket error: ${error.message}`));
    client.on('close', async () => {
      clearTimeout(timer);
      clearInterval(checkTimer);
      clearTimeout(lengthTimer);
      clearTimeout(consentTimer);
      clearTimeout(tokenTimer);
      state = 'closed';
      if (session) {
        session.close();
        session = null;
        slots.release();
      }
      // The last partial second is written before the account is free again, so the next session reads
      // the full total.
      if (meter) {
        try { await meter.flush({ final: true }); } catch (error) { log(`[${id}] usage write on close failed: ${error.message}`); }
        const { meteredSeconds, streamedSeconds } = meter.totals;
        log(`[${id}] metered ${meteredSeconds} s of ${streamedSeconds} s streamed`);
      }
      if (userId && listening.get(userId) === id) listening.delete(userId);
    });
  });

  return server;
}
