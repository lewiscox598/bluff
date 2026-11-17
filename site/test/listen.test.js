// The web app's listening page (task P4-10), end to end by keyboard: the real /listen page and the real API
// front door (proxy/api.js) with stand-in sessions. No device is opened: getDisplayMedia, getUserMedia, the
// AudioContext, the worklet node and Picture-in-Picture are stand-ins in the page (the real worklet still loads
// under the CSP, through an OfflineAudioContext). Silent harness. Skipped when no headless browser is installed.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import vm from 'node:vm';
import { createApi, createRateLimiter } from '../../proxy/api.js';
import { CONSENT_VERSION } from '../../proxy/consent-version.js';
import { chromePath, openBrowser } from '../scripts/browser.js';
import { clock, confidenceLabel } from '../lib/labels.js';
import { PRACTISE_COOKIE, sealToken } from '../lib/practise.js';
import { SESSION_COOKIE, newSession, seal } from '../lib/session.js';
import { startSite } from './server.js';

let browserMissing = false;
try { chromePath(); } catch (error) { browserMissing = error.message; }
const KEY = crypto.randomBytes(32).toString('base64');
process.env.SESSION_KEY = KEY;
process.env.BLUFF_SITE_URL = 'http://127.0.0.1:1';
process.env.BLUFF_WEBAPP = 'on';
const UID = '3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';
const FLAGS = [
  { id: 1, quote: 'Either we build the bridge or this town has no future.', fallacy: 'false dilemma', explanation: 'It may offer only two options when there are more.', confidence: 0.86 },
  { id: 2, quote: 'Crime has doubled under this council.', fallacy: 'claim with no reason given', family: 'unsupported', explanation: 'No reason was given for this in what Bluff heard.', confidence: 0.8 },
];
let site;
let api;
let browser;
const seen = { sessions: 0, frames: 0, explains: [], asks: 0 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  if (browserMissing) return;
  site = await startSite();
  process.env.BLUFF_SITE_URL = site.url;
  api = createApi({
    siteOrigin: site.url, webapp: true,
    isEntitled: async () => true, billingPeriod: async () => null,
    usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: (() => { const recorded = []; return { has: async (u, v) => recorded.includes(v), record: async (u, v) => { recorded.push(v); } }; })(),
    startSession: (client) => {
      seen.sessions += 1;
      let sent = false;
      return { onAudio: () => { seen.frames += 1; if (!sent && seen.frames >= 6) { sent = true; client.send(JSON.stringify({ type: 'flags', flags: FLAGS })); } }, onText: () => {}, close: () => {} };
    },
    review: {
      explainFn: async ({ flags, overall }) => { seen.explains.push({ ids: flags.map((f) => f.id), overall }); return { items: flags.map((f) => ({ id: f.id, text: `Explained ${f.id}.`, fair: 'The strongest version of this point would be that the bridge matters.', question: 'What other options were looked at?' })), overall: overall ? 'Bluff noticed two possible weak steps.' : null }; },
      answerFn: async () => { seen.asks += 1; return 'It may be a false dilemma because other options may exist.'; },
    },
    verifyToken: async () => ({ subject: 'entra:7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', expiresAt: Date.now() + 3600000 }),
    users: { forSubject: async () => UID },
    log: () => {}, limiter: createRateLimiter({ max: 50 }),
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  process.env.BLUFF_API_URL = `ws://127.0.0.1:${api.address().port}`;
  browser = await openBrowser();
});
after(async () => { browser?.close(); api?.close(); await site?.close(); });

// Stand-ins: no device is opened.
const STANDINS = `(() => {
  window.__asked = { display: 0, user: [] };
  window.__fetched = [];
  const realFetch = window.fetch.bind(window);
  window.fetch = (url, init) => { window.__fetched.push(String(url)); return realFetch(url, init); };
  const track = () => { const t = new EventTarget(); t.kind = 'audio'; t.stop = () => {}; return t; };
  navigator.mediaDevices.getDisplayMedia = async () => {
    window.__asked.display += 1;
    const audio = track();
    const video = { kind: 'video', label: 'Debate - YouTube', stop() {}, getSettings: () => ({ displaySurface: 'browser' }) };
    return { getTracks: () => [audio, video], getAudioTracks: () => [audio], getVideoTracks: () => [video] };
  };
  navigator.mediaDevices.getUserMedia = async (c) => { window.__asked.user.push(c); const a = track(); return { getTracks: () => [a], getAudioTracks: () => [a] }; };
  window.CaptureController = class { setFocusBehavior(b) { window.__focus = b; } };
  window.MediaStream = class { constructor(tracks) { this.tracks = tracks; } };
  window.AudioContext = class {
    constructor() { this.audioWorklet = { addModule: (url) => new OfflineAudioContext(1, 128, 16000).audioWorklet.addModule(url).then(() => { window.__workletLoaded = true; }) }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    close() { return Promise.resolve(); }
  };
  window.AudioWorkletNode = class { constructor() { this.port = { onmessage: null }; setInterval(() => this.port.onmessage?.({ data: new Int16Array(1600).buffer }), 100); } };
  // Defined, not assigned: the browser's own documentPictureInPicture cannot be replaced by assignment.
  Object.defineProperty(window, 'documentPictureInPicture', { configurable: true, value: { requestWindow: async () => { const w = window.open('', '', 'width=380,height=560'); window.__pip = w; return w; } } });
})()`;
const value = async (expression) => {
  const { result, exceptionDetails } = await browser.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const key = async (k, code, vk, text) => {
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
  await wait(150);
};
const enter = () => key('Enter', 'Enter', 13, '\r');
const space = () => key(' ', 'Space', 32, ' ');
const until = async (expression, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await value(`Boolean(${expression})`)) return true; await wait(100); }
  return false;
};
async function open() {
  await browser.page.send('Network.enable');
  const exp = Math.floor(Date.now() / 1000) + 3000;
  for (const [name, val] of [[SESSION_COOKIE, seal(newSession(UID), KEY)], [PRACTISE_COOKIE, sealToken({ uid: UID, token: 'x.y.z', exp }, KEY)]]) {
    await browser.page.send('Network.setCookie', { name, value: val, url: site.url, path: '/', secure: true, httpOnly: true, sameSite: 'Lax' });
  }
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false });
  const added = await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: STANDINS });
  browser.errors.length = 0;
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${site.url}/listen` });
  await loaded;
  await browser.page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.identifier });
  await until("document.querySelector('.listen__share')");
}

test('a whole session by keyboard: declare, share, notice, notes, explain, on top, stop, breakdown, ask', { skip: browserMissing }, async () => {
  await open();
  assert.equal(await value("document.querySelector('.listen__share').disabled"), true, 'no sharing before the declaration');
  await value("document.querySelector('.listen__share').click()");
  await wait(200);
  assert.equal(await value('window.__asked.display'), 0, 'nothing asked of the browser');

  await value("document.querySelector('.listen__declare-box').focus()");
  await space();
  await value("document.querySelector('.listen__share').focus()");
  await enter();
  assert.ok(await until("document.activeElement?.classList.contains('listen__accept')"), 'the notice');
  assert.equal(await value('window.__focus'), 'no-focus-change', 'the shared tab does not take the focus');
  await enter();
  assert.ok(await until("document.querySelectorAll('.listen__note').length === 1"), 'one live note');
  assert.match(await value("document.querySelector('.listen__note').textContent"), /Possible false dilemma/);
  assert.equal(await value("document.body.textContent.includes('Crime has doubled')"), false, 'the unsupported claim waits for the breakdown');
  assert.equal(await value('window.__workletLoaded === true'), true, 'the real worklet loaded under the CSP');

  await value("document.querySelector('.listen__explain').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.listen__note').textContent.includes('Explained 1.')"));
  assert.match(await value("document.querySelector('.listen__note').textContent"), /At its strongest.*A question to ask/s);

  await value("document.querySelector('.listen__pip').focus()");
  await enter();
  assert.ok(await until("window.__pip && window.__pip.document.querySelector('.listen__note')"), 'the notes in the window on top');
  assert.match(await value("document.querySelector('#main').textContent"), /The notes are in the window on top\./);

  await value("document.querySelector('.listen__stop').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.listen__overall')?.textContent === 'Bluff noticed two possible weak steps.'"), 'the overview');
  assert.equal(await value("document.querySelectorAll('.listen__note').length"), 2, 'every note, the unsupported one too');
  assert.equal(await value("document.querySelectorAll('.listen__note--quiet').length"), 1, 'quieter');
  await value("document.getElementById('question').focus()");
  for (const ch of 'Why?') await key(ch, '', 0, ch);
  await enter();
  assert.ok(await until("document.querySelector('.listen__chat')?.textContent.includes('Bluff (AI): It may be a false dilemma')"));

  assert.equal(seen.sessions, 1);
  assert.ok(seen.frames >= 6);
  assert.deepEqual(seen.explains.map((e) => e.overall), [false, true]);
  assert.equal(seen.asks, 1);
  assert.deepEqual(await value('window.__csp ?? []'), [], 'no CSP violation');
  assert.deepEqual(browser.errors, []);
});

test('the microphone fallback hears the sound as it plays', { skip: browserMissing }, async () => {
  await open();
  await value("document.querySelector('.listen__declare-box').click()");
  await value("document.querySelector('.listen__mic').focus()");
  await enter();
  assert.ok(await until('window.__asked.user.length === 1'));
  assert.deepEqual(await value('window.__asked.user[0]'), { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  assert.equal(await value('window.__asked.display'), 0);
  // Its own notice, with the microphone's version from the API (never the tab's).
  assert.ok(await until("document.querySelector('.listen__mic-notice')"), 'the microphone notice');
  const notice = await value("document.querySelector('.listen__notice').textContent");
  assert.match(notice, /the sound your microphone picks up is sent to ElevenLabs to be transcribed, and the transcript to Anthropic/);
  assert.match(notice, /The microphone picks up everyone nearby[\s\S]*only where the people near you know Bluff is listening/);
  assert.match(notice, /\(version mic-draft-2026-11-17\)/);
  assert.doesNotMatch(notice, /the audio of the tab/);
});

test('the labels match the extension\'s, and the notice is the extension\'s, word for word', () => {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../../extension/labels.js', import.meta.url), 'utf8'), context);
  for (const [c, l] of [[0.7, undefined], [0.79, undefined], [0.8, undefined], [0.95, 'less'], [0.71, 'fairly']]) assert.deepEqual(confidenceLabel(c, l), { ...context.BluffLabels.confidenceLabel(c, l) });
  for (const s of [0, 59, 754, 3754]) assert.equal(clock(s), context.BluffLabels.clock(s));
  const panel = readFileSync(new URL('../../extension/panel.html', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../app/listen/listen-app.jsx', import.meta.url), 'utf8');
  const consent = panel.slice(panel.indexOf('id="consent"'), panel.indexOf('</div>', panel.indexOf('id="consent"')));
  const notice = [...consent.matchAll(/<p class="copy" data-draft="legal">([^<]+)<\/p>/g)].map((m) => m[1]);
  assert.equal(notice.length, 2);
  for (const p of notice) assert.ok(page.includes(`<p data-draft="legal">${p}</p>`), p.slice(0, 40));
  assert.match(page, /DRAFT WORDING for Lewis and the solicitor: the microphone's own notice \(MIC_CONSENT_VERSION; decision 4\)/);
  assert.equal(typeof CONSENT_VERSION, 'string');
});

test('history (task P4-11): the session kept on this device, opened, exported, deleted; off keeps nothing', { skip: browserMissing }, async () => {
  // The first test's session ended on the breakdown; back to the start shows it kept.
  const fs = await import('node:fs');
  const dir = fs.mkdtempSync(`${(await import('node:os')).tmpdir()}/bluff-history-`);
  await browser.page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await open();
  assert.ok(await until("document.querySelectorAll('.listen__past-item').length === 1"), 'one session kept');
  assert.match(await value("document.querySelector('.listen__past-item').textContent"), /a shared tab|Debate - YouTube/);
  const record = await value(`new Promise((resolve) => { const r = indexedDB.open('bluff-history'); r.onsuccess = () => { const g = r.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => resolve(g.result); }; })`);
  assert.equal(record.length, 1);
  assert.deepEqual(Object.keys(record[0]).sort(), ['id', 'notes', 'overall', 'savedAt', 'seconds', 'source', 'title']);
  assert.equal(record[0].overall, 'Bluff noticed two possible weak steps.', 'completed with the overview');
  assert.equal(record[0].notes.length, 2);
  assert.deepEqual(record[0].notes.map((n) => n.text).sort(), ['Explained 1.', 'Explained 2.'], 'with the explanations');
  assert.doesNotMatch(JSON.stringify(record), /x\.y\.z|audio|transcript/, 'never a token, audio or a transcript');

  await value("document.querySelector('.listen__open').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.listen__opened .listen__note')"), 'opened, read-only');
  assert.equal(await value("document.querySelectorAll('.listen__opened .listen__explain').length"), 0);

  await value("[...document.querySelectorAll('.listen__past-item button')].find((b) => b.textContent === 'Export').focus()");
  await enter();
  const end = Date.now() + 5000;
  while (!fs.readdirSync(dir).some((f) => f.endsWith('.txt')) && Date.now() < end) await wait(100);
  const exported = fs.readFileSync(`${dir}/${fs.readdirSync(dir).find((f) => f.endsWith('.txt'))}`, 'utf8');
  assert.match(exported, /Possible false dilemma/);
  assert.ok(exported.endsWith('Made by AI (Bluff). Automatic transcript, may contain errors. Bluff suggests; it does not judge.'));
  fs.rmSync(dir, { recursive: true, force: true });
  await value("document.querySelector('.listen__clear').focus()");
  await enter();
  assert.ok(await until("document.activeElement?.classList.contains('listen__clear-no')"), 'it asks first, focus on keeping them');
  await value("document.querySelector('.listen__clear-yes').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.listen__history .listen__none')?.textContent === 'No sessions kept yet.'"), 'all deleted');

  // History off: a whole new session keeps nothing.
  await value("document.querySelector('.listen__history-box').click()");
  await value("document.querySelector('.listen__declare-box').click()");
  await value("document.querySelector('.listen__mic').click()");
  assert.ok(await until("document.querySelector('.listen__accept')"));
  await value("document.querySelector('.listen__accept').click()");
  assert.ok(await until("document.querySelector('.listen__stop')"));
  await wait(1200);
  await value("document.querySelector('.listen__stop').click()");
  await wait(1500);
  const after = await value(`new Promise((resolve) => { const r = indexedDB.open('bluff-history'); r.onsuccess = () => { const g = r.result.transaction('sessions').objectStore('sessions').getAll(); g.onsuccess = () => resolve(g.result.length); }; })`);
  assert.equal(after, 0, 'history off: nothing kept');
  assert.deepEqual([...new Set(await value('window.__fetched'))], ['/practise/token'], 'nothing else leaves the page');
});
