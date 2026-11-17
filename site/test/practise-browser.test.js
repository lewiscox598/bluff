// Practise mode end to end in a real browser (task P4-21): the /practise page, the real API front door
// (proxy/api.js createApi) with Scribe and Claude replaced by stand-ins, and Chrome's fake microphone. By
// keyboard alone: choose a prompt, start, accept the notice, answer, finish the answer, read the notes, and
// see the summary. Also: no CSP violation (the worklet loads from this site), no error, the connection is a
// practise one with its own consent, and audio is sent only while answering.
//
// Silent (scripts/browser.js): headless, --mute-audio, the pmset watchdog. No audio device is touched: Chrome's
// fake-microphone flags opened the Mac's real audio input (the watchdog stopped two runs, 2026-11-17), so the
// page's microphone, AudioContext and worklet node are stand-ins that send silent 100 ms frames, and the real
// worklet's loading under the CSP is checked through an OfflineAudioContext, which renders in memory only.
// Skipped, with the reason, when no headless browser is installed.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApi, createRateLimiter } from '../../proxy/api.js';
import { PRACTISE_CONSENT_VERSION } from '../../proxy/consent-version.js';
import { chromePath, openBrowser } from '../scripts/browser.js';
import { PRACTISE_COOKIE, sealToken } from '../lib/practise.js';
import { SESSION_COOKIE, newSession, seal } from '../lib/session.js';
import { startSite } from './server.js';

let browserMissing = false;
try { chromePath(); } catch (error) { browserMissing = error.message; }

const KEY = crypto.randomBytes(32).toString('base64');
process.env.SESSION_KEY = KEY;
process.env.BLUFF_SITE_URL = 'http://127.0.0.1:1';
process.env.BLUFF_PRACTISE = 'on';
const UID = '3f1c2a9e-8b7d-4c6e-9a1b-2d3e4f5a6b7c';
const NOTE = { id: 1, quote: 'everyone I have asked agrees, so it must be right', fallacy: 'hasty generalisation', explanation: 'You judged from the people you asked.', confidence: 0.82 };

let site;
let api;
let browser;
const seen = { sessions: [], frames: [], consents: [], explains: [] };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  if (browserMissing) return;
  site = await startSite();
  process.env.BLUFF_SITE_URL = site.url;
  api = createApi({
    siteOrigin: site.url,
    isEntitled: async () => true,
    billingPeriod: async () => null,
    usage: { secondsUsed: async () => 0, add: async () => {} },
    consent: { has: async (u, v) => seen.consents.includes(v), record: async (u, v) => { seen.consents.push(v); } },
    startSession: (client, id, options) => {
      seen.sessions.push(options);
      let sent = false;
      return {
        onAudio: (frame) => {
          seen.frames.push(frame.length);
          if (!sent && seen.frames.length >= 8) { sent = true; client.send(JSON.stringify({ type: 'flags', flags: [NOTE] })); }
        },
        onText: () => {},
        close: () => {},
      };
    },
    review: { explainFn: async ({ flags, practise }) => {
      seen.explains.push({ practise, ids: flags.map((f) => f.id) });
      return { items: flags.map((f) => ({ id: f.id, text: 'You said everyone you asked agrees. That may be a small group to judge from.',
        fair: 'A stronger way to put this would be to say how many people you asked, and who they were.', question: 'How many people did you ask, and how were they chosen?' })), overall: null };
    } },
    verifyToken: async () => ({ subject: 'entra:7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', expiresAt: Date.now() + 3600000 }),
    users: { forSubject: async () => UID },
    log: () => {},
    limiter: createRateLimiter({ max: 50 }),
  });
  await new Promise((r) => api.listen(0, '127.0.0.1', r));
  process.env.BLUFF_API_URL = `ws://127.0.0.1:${api.address().port}`;
  browser = await openBrowser();
});
after(async () => { browser?.close(); api?.close(); await site?.close(); });

// Stand-ins for the audio stack, on the practice page only: no device is opened. addModule still loads the
// real worklet, through an OfflineAudioContext, so the CSP decides as it would.
const NO_DEVICES = `(() => {
  window.__frames = 0;
  navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }] });
  window.AudioContext = class {
    constructor() { this.audioWorklet = { addModule: (url) => new OfflineAudioContext(1, 128, 16000).audioWorklet.addModule(url).then(() => { window.__workletLoaded = true; }) }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createAnalyser() { return { fftSize: 512, getFloatTimeDomainData(a) { a.fill(0.05); } }; }
    close() { return Promise.resolve(); }
  };
  window.AudioWorkletNode = class {
    constructor() { this.port = { onmessage: null }; setInterval(() => { if (this.port.onmessage) { window.__frames += 1; this.port.onmessage({ data: new Int16Array(1600).buffer }); } }, 100); }
  };
})()`;

const value = async (expression) => {
  const { result, exceptionDetails } = await browser.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const enter = async () => {
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await browser.page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
};
const until = async (expression, ms = 10000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await value(`Boolean(${expression})`)) return true; await wait(100); }
  return false;
};

test('a whole practice by keyboard: prompt, notice, answer, notes and summary', { skip: browserMissing }, async () => {
  await browser.page.send('Network.enable');
  const exp = Math.floor(Date.now() / 1000) + 3000;
  for (const [name, val] of [[SESSION_COOKIE, seal(newSession(UID), KEY)], [PRACTISE_COOKIE, sealToken({ uid: UID, token: 'x.y.z', exp }, KEY)]]) {
    const { success } = await browser.page.send('Network.setCookie', { name, value: val, url: site.url, path: '/', secure: true, httpOnly: true, sameSite: 'Lax' });
    assert.ok(success, `${name} set`);
  }
  await browser.page.send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 900, deviceScaleFactor: 1, mobile: false });
  browser.errors.length = 0;
  await browser.page.send('Page.addScriptToEvaluateOnNewDocument', { source: NO_DEVICES });
  const loaded = browser.page.once('Page.loadEventFired');
  await browser.page.send('Page.navigate', { url: `${site.url}/practise` });
  await loaded;
  assert.ok(await until("document.querySelector('.practise__prompt')"), 'the prompts show');

  await value("document.querySelector('.practise__prompt').focus()");
  await enter();
  assert.ok(await until("document.querySelector('.practise__prompt').getAttribute('aria-pressed') === 'true'"));
  await value("document.querySelector('.practise__start').focus()");
  await enter();
  assert.ok(await until("document.activeElement?.classList.contains('practise__accept')"), 'the notice, with focus on I understand');
  assert.match(await value("document.querySelector('.practise__notice').textContent"), /Bluff does not keep a recording/);
  await enter();
  assert.ok(await until("document.activeElement?.classList.contains('practise__record')"), 'ready to answer');
  assert.deepEqual(seen.consents, [PRACTISE_CONSENT_VERSION]);
  assert.equal(seen.frames.length, 0, 'no audio before answering');

  await enter(); // Start answering: the fake microphone
  assert.ok(await until("document.activeElement?.classList.contains('practise__done')"), 'recording');
  assert.ok(await (async () => { const end = Date.now() + 8000; while (seen.frames.length < 10 && Date.now() < end) await wait(100); return seen.frames.length >= 10; })(), 'frames reach the API');
  assert.ok(seen.frames.every((n) => n === 3200), '100 ms frames of 16-bit audio');
  assert.equal(await value('window.__workletLoaded === true'), true, 'the real worklet loaded from this site');
  await enter(); // Done with this answer
  assert.ok(await until("document.activeElement?.classList.contains('practise__feedback-heading')", 15000), 'the notes, with focus on their heading');
  const framesAtDone = seen.frames.length;
  const note = await value("document.querySelector('.practise__note').textContent");
  assert.match(note, /everyone I have asked agrees/);
  assert.match(note, /This step may be weak: possible hasty generalisation\./);
  assert.match(note, /A stronger way to make your point/);
  assert.match(note, /A question you might be asked/);
  assert.equal(await value("document.querySelector('.practise__ai').textContent"), 'Made by AI (Bluff). These notes can be wrong.', 'labelled as AI (task L-02)');
  assert.deepEqual(seen.explains, [{ practise: true, ids: [1] }]);
  await wait(1000);
  assert.equal(seen.frames.length, framesAtDone, 'no audio after the answer');

  await value("[...document.querySelectorAll('.practise__actions button')].find((b) => b.textContent.startsWith('Finish')).focus()");
  await enter();
  assert.ok(await until("document.activeElement?.classList.contains('practise__summary-heading')"), 'the summary');
  assert.match(await value("document.querySelector('.practise__app .lead')?.textContent ?? ''"), /possible hasty generalisation \(1\)/);

  assert.equal(seen.sessions.length, 1);
  assert.equal(seen.sessions[0].practise, true);
  assert.deepEqual(await value('window.__csp ?? []'), [], 'no CSP violation: the worklet and the API connection are allowed');
  assert.deepEqual(browser.errors, []);
});
