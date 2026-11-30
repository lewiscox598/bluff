// Practise mode at the API (task P4-21). One test per risk: the website's origin reaching anything but a
// practise connection; the test pass accepted from the website; a practise connection sharing the tab
// listening consent; the extension's behaviour changing; a mistyped BLUFF_SITE_ORIGIN letting another site in;
// and the practice prompt or wording not reaching the model.
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import WebSocket from 'ws';
import { PRACTISE_PROMPT, SYSTEM_PROMPT, analyse } from './analyser.js';
import { EXTENSION_ORIGIN, createApi, createRateLimiter, siteOrigin } from './api.js';
import { CONSENT_VERSION, MIC_CONSENT_VERSION, PRACTISE_CONSENT_VERSION } from './consent-version.js';
import { explain, explainPrompt, fairWording } from './review.js';
import { startSession } from './session.js';

const SITE = 'https://site.example';
const PASS = 'a'.repeat(64);
const USER = '11111111-1111-4111-8111-111111111111';
const consents = { asked: [], recorded: [] };
const sessions = [];

function makeServer(overrides = {}) {
  return createApi({
    testPass: PASS,
    siteOrigin: [SITE],
    isEntitled: async () => true,
    billingPeriod: async () => null,
    usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: {
      has: async (userId, version) => { consents.asked.push(version); return consents.recorded.includes(version); },
      record: async (userId, version) => { consents.recorded.push(version); },
    },
    startSession: (client, id, options) => {
      sessions.push(options);
      return { onAudio: () => {}, onText: () => {}, close: () => {} };
    },
    verifyToken: async () => ({ subject: 'entra:00000000-0000-4000-8000-0000000000aa', expiresAt: Date.now() + 3600000 }),
    users: { forSubject: async () => USER },
    log: () => {},
    authTimeoutMs: 200,
    limiter: createRateLimiter({ max: 50 }),
    ...overrides,
  });
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `ws://127.0.0.1:${server.address().port}`;
}

// Opens a socket from origin, sends messages one by one as each answer arrives, and resolves with how it ended.
function run(url, origin, script) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { origin });
    const received = [];
    let step = 0;
    const next = () => { if (step < script.length) ws.send(JSON.stringify(script[step++])); else setTimeout(() => ws.close(1000), 30); };
    ws.on('open', next);
    ws.on('message', (data) => { received.push(JSON.parse(String(data))); next(); });
    ws.on('unexpected-response', (_req, res) => resolve({ http: res.statusCode }));
    ws.on('close', (code, reason) => resolve({ code, reason: String(reason), received }));
    ws.on('error', () => {});
  });
}

let server;
let url;
before(async () => { server = makeServer(); url = await listen(server); });
after(() => server.close());

const token = (mode) => ({ type: 'auth', token: 'x.y.z', ...(mode ? { mode } : {}) });

test('the website opens a practise connection with its own consent, and the session is a practise one', async () => {
  consents.asked.length = 0; consents.recorded.length = 0; sessions.length = 0;
  const result = await run(url, SITE, [token('practise'), { type: 'consent', version: PRACTISE_CONSENT_VERSION }]);
  assert.equal(result.code, 1000);
  assert.deepEqual(result.received, [
    { type: 'ready', consent: { version: PRACTISE_CONSENT_VERSION, recorded: false } },
    { type: 'ready', consent: { version: PRACTISE_CONSENT_VERSION, recorded: true } },
  ]);
  assert.deepEqual(consents.asked, [PRACTISE_CONSENT_VERSION], 'the tab notice is never asked for or counted');
  assert.deepEqual(consents.recorded, [PRACTISE_CONSENT_VERSION]);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].practise, true);
  assert.notEqual(PRACTISE_CONSENT_VERSION, CONSENT_VERSION);
});

test('the website may open nothing else, never with the test pass; the tab notice does not stand in', async () => {
  sessions.length = 0;
  for (const [what, origin, script, code] of [
    ['the test pass from the website', SITE, [{ type: 'auth', pass: PASS, mode: 'practise' }], 4401],
    ['a listening connection from the website', SITE, [token()], 4400],
    ['a review connection from the website', SITE, [token('review')], 4400],
    ['practise from the extension', EXTENSION_ORIGIN, [token('practise')], 4400],
    ['the tab notice on a practise connection', SITE, [token('practise'), { type: 'consent', version: CONSENT_VERSION }], 4412],
  ]) {
    consents.recorded.length = 0;
    const result = await run(url, origin, script);
    assert.equal(result.code, code, what);
  }
  assert.equal(sessions.length, 0, 'no session started');
  assert.deepEqual((await run(url, 'https://other.example', [token('practise')])).http, 403, 'another site');
});

test('the extension is unchanged: the tab notice, no practise session, and the site refused when no origin is set', async () => {
  consents.asked.length = 0; consents.recorded.length = 0; sessions.length = 0;
  const result = await run(url, EXTENSION_ORIGIN, [{ type: 'auth', pass: PASS }, { type: 'consent', version: CONSENT_VERSION }]);
  assert.equal(result.received[0].consent.version, CONSENT_VERSION);
  assert.deepEqual(consents.asked, [CONSENT_VERSION]);
  assert.equal(sessions[0].practise, false);

  const closed = makeServer({ siteOrigin: null });
  const closedUrl = await listen(closed);
  try {
    assert.equal((await run(closedUrl, SITE, [token('practise')])).http, 403, 'no BLUFF_SITE_ORIGIN, no website');
  } finally { closed.close(); }
});

test('BLUFF_SITE_ORIGIN must be exact https origins separated by commas, or unset', () => {
  assert.equal(siteOrigin(undefined), null);
  assert.equal(siteOrigin(''), null);
  assert.deepEqual(siteOrigin('https://bluff-site.example'), ['https://bluff-site.example']);
  // Task P4-07: the domain and the old address, while both serve.
  assert.deepEqual(siteOrigin('https://callbluff.app,https://bluff-site.example'), ['https://callbluff.app', 'https://bluff-site.example']);
  for (const bad of ['http://bluff-site.example', 'https://bluff-site.example/', 'https://bluff-site.example/practise', 'bluff-site.example', '*', 'https://a.example, https://b.example', 'https://a.example,', 'https://a.example,http://b.example']) {
    assert.throws(() => siteOrigin(bad), /BLUFF_SITE_ORIGIN must be https origins/, bad);
  }
});

test('the practice prompt reaches the model, with the same rules and the person addressed as "you"', async () => {
  assert.ok(PRACTISE_PROMPT.startsWith(SYSTEM_PROMPT), 'the same conditions, floor and checks');
  assert.match(PRACTISE_PROMPT, /practising their own answer aloud/);
  assert.match(PRACTISE_PROMPT, /never that they are wrong, bad or failed/);
  let system;
  const client = { messages: { stream: (params) => { system = params.system[0].text; return { on() {}, finalMessage: async () => ({ stop_reason: 'end_turn', parsed_output: { flags: [] }, usage: {}, content: [] }) }; } } };
  await analyse({ text: 'Everyone I asked agreed, so it must be true.' }, { client, log: () => {}, prompt: PRACTISE_PROMPT });
  assert.equal(system, PRACTISE_PROMPT);
  await analyse({ text: 'Everyone I asked agreed, so it must be true.' }, { client, log: () => {} });
  assert.equal(system, SYSTEM_PROMPT, 'listening keeps its own prompt');

  // The session passes the prompt to every analyser call.
  const prompts = [];
  const fakeSocket = { readyState: WebSocket.OPEN, send() {}, close() {} };
  let relay;
  const session = startSession(fakeSocket, 1, {
    write: () => {}, prompt: PRACTISE_PROMPT, settings: { intervalMs: 1 },
    relay: (options) => { relay = options; return { push: () => {}, close: () => {} }; },
    run: async (input, options) => { prompts.push(options.prompt); return []; },
  });
  relay.onCommitted?.('Everyone I asked agreed, so it must be true.');
  relay.onPartial?.('Everyone I asked agreed');
  await new Promise((r) => setTimeout(r, 30));
  session.close();
  assert.ok(prompts.length > 0 && prompts.every((p) => p === PRACTISE_PROMPT));
});

test('practice explanations are written to the person, and harsh words never reach them', async () => {
  const flag = { id: 1, fallacy: 'hasty generalisation', quote: 'Everyone I asked agreed, so it must be true.', confidence: 0.8 };
  const prompt = explainPrompt([flag], false, true, true);
  assert.match(prompt, /practised their own answer aloud/);
  assert.match(prompt, /Begin "A stronger way to put this would be"/);
  assert.match(prompt, /a listener might ask them/);
  assert.match(prompt, /Never say they were wrong, bad, poor or failed/);
  assert.equal(explainPrompt([flag], false, true, false).includes('practised'), false, 'listening keeps its own prompt');

  assert.equal(fairWording('fair', 'A stronger way to put this would be that the people you asked were all keen, and you should say how many.', { practise: true }) !== null, true, '"should" is fine in coaching');
  assert.equal(fairWording('fair', 'You should vote for it.'), null, 'but not about a third party');
  for (const harsh of ['That was a bad answer.', 'You failed to give evidence.', 'A poor point.']) assert.equal(fairWording('fair', harsh, { practise: true }), null, harsh);

  const client = { messages: { stream: (params) => ({ finalMessage: async () => ({ stop_reason: 'end_turn', usage: {}, parsed_output: { overall: '', items: [
    { id: 1, text: 'You said everyone agreed. That may be a small group to judge from.', fair: 'A stronger way to put this would be to say how many people you asked.', question: 'How many people did you ask, and how were they chosen?' },
  ] }, params }) }) } };
  const out = await explain({ flags: [flag], overall: false, fair: true, practise: true }, { client, log: () => {} });
  assert.deepEqual(out.items[0], { id: 1, text: 'You said everyone agreed. That may be a small group to judge from.', fair: 'A stronger way to put this would be to say how many people you asked.', question: 'How many people did you ask, and how were they chosen?' });
});

test('with the web app on (task P4-09), the website may also listen and review by token; never with the pass', async () => {
  const web = makeServer({ webapp: true });
  const webUrl = await listen(web);
  try {
    sessions.length = 0;
    consents.recorded.length = 0;
    const listening = await run(webUrl, SITE, [token(), { type: 'consent', version: CONSENT_VERSION }]);
    assert.equal(listening.received[0].consent.version, CONSENT_VERSION, 'the tab notice, as in the extension');
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].practise, false);
    consents.recorded.push(CONSENT_VERSION);
    const review = await run(webUrl, SITE, [token('review')]);
    assert.equal(review.received[0].mode, 'review');
    assert.equal((await run(webUrl, SITE, [{ type: 'auth', pass: PASS }])).code, 4401, 'never the test pass from the website');
    assert.equal((await run(webUrl, EXTENSION_ORIGIN, [token('practise')])).code, 4400, 'practise still only from the website');
  } finally { web.close(); }
});

test('the web app\'s microphone needs its own notice, never the tab one, and only the website may ask for it', async () => {
  const web = makeServer({ webapp: true });
  const webUrl = await listen(web);
  const mic = { type: 'auth', token: 'x.y.z', source: 'mic' };
  try {
    consents.asked.length = 0; consents.recorded.length = 0; sessions.length = 0;
    const result = await run(webUrl, SITE, [mic, { type: 'consent', version: MIC_CONSENT_VERSION }]);
    assert.deepEqual(result.received.map((m) => m.consent), [{ version: MIC_CONSENT_VERSION, recorded: false }, { version: MIC_CONSENT_VERSION, recorded: true }]);
    assert.deepEqual(consents.asked, [MIC_CONSENT_VERSION], 'the tab notice is not asked for');
    assert.equal(sessions.length, 1);
    consents.recorded.length = 0;
    consents.recorded.push(CONSENT_VERSION); // the tab notice accepted does not stand in for the microphone's
    assert.equal((await run(webUrl, SITE, [mic, { type: 'consent', version: CONSENT_VERSION }])).code, 4412);
    for (const [what, origin, message] of [
      ['from the extension', EXTENSION_ORIGIN, mic],
      ['on a practise connection', SITE, { ...mic, mode: 'practise' }],
      ['on a review connection', SITE, { ...mic, mode: 'review' }],
      ['an unknown source', SITE, { ...mic, source: 'radio' }],
    ]) assert.equal((await run(webUrl, origin, [message])).code, 4400, what);
    assert.notEqual(MIC_CONSENT_VERSION, CONSENT_VERSION);
    assert.notEqual(MIC_CONSENT_VERSION, PRACTISE_CONSENT_VERSION);
  } finally { web.close(); }
});
