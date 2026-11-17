// The side panel and the on-page B (task P3-12a; design/mockups/09-side-panel.html and 11-page-b.html).
// Offline: the manifest and the icon click, the panel's views and its list of flags, the words for
// confidence, the reset date, the replay against a fake video (which must never touch muted or volume),
// the video clock, the full-screen host rule and the audio clock.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { createAudioClock } from '../extension/audio-clock.js';
import { CONSENT_VERSION } from '../extension/consent-version.js';
import { addFlags, countLine, hide, panelView, retract, setVideo, undo } from '../extension/panel-view.js';

const read = (file) => readFileSync(new URL(`../extension/${file}`, import.meta.url), 'utf8');

// labels.js and replay.js are classic scripts shared by the page script and the panel: run them as such.
function classic(file, extra = {}) {
  const sandbox = { ...extra };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read(file), sandbox);
  return sandbox;
}
const { BluffLabels } = classic('labels.js');
const { BluffReplay } = classic('replay.js');

test('the manifest adds only sidePanel, has no popup, no default panel and no host access or declared scripts', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.ok(manifest.permissions.includes('sidePanel'));
  assert.equal(manifest.action.default_popup, undefined, 'a popup would stop action.onClicked firing');
  assert.equal(manifest.side_panel, undefined, 'no panel for every tab: it is opened per tab');
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined, 'the page script is injected on the click, never declared');
  assert.ok(Number(manifest.minimum_chrome_version) >= 116, 'sidePanel.open needs Chrome 116');
});

test('the icon click opens this tab\'s panel with nothing awaited before open, so the click still counts', () => {
  const source = read('background.js');
  const start = source.indexOf('chrome.action.onClicked.addListener(');
  assert.ok(start > 0);
  const handler = source.slice(start, source.indexOf('\n});', start));
  assert.doesNotMatch(handler, /addListener\(async/, 'the listener must not be async');
  const before = handler.slice(0, handler.indexOf('chrome.sidePanel.open('));
  assert.match(before, /chrome\.sidePanel\.setOptions\(\{ tabId: tab\.id, path: `panel\.html\?tab=\$\{tab\.id\}`, enabled: true \}\)/);
  assert.doesNotMatch(before, /await|\.then\(/, 'nothing may wait before open()');
  assert.match(handler, /chrome\.sidePanel\.open\(\{ tabId: tab\.id \}\)/);
});

test('the panel shows the right view for every state', () => {
  const s = { acceptedVersion: CONSENT_VERSION, capturedTabId: null, tabId: 5, granted: true, problem: null, hasFlags: false };
  const cases = [
    ['a. no consent yet', { ...s, acceptedVersion: undefined }, 'consent'],
    ['b. ready', s, 'ready'],
    ['c, d. listening to this tab', { ...s, capturedTabId: 5 }, 'listening'],
    ['listening elsewhere', { ...s, capturedTabId: 9 }, 'ready'],
    ['e. stopped with flags kept', { ...s, hasFlags: true }, 'stopped'],
    ['f. monthly limit', { ...s, problem: { code: 4408, text: 'x' }, hasFlags: true }, 'refusal'],
    ['another refusal', { ...s, problem: { code: 4529, text: 'x' } }, 'ready'],
    ['g. no grant', { ...s, granted: false }, 'needs-click'],
    ['g. no grant, flags kept', { ...s, granted: false, hasFlags: true }, 'needs-click'],
    ['listening wins over a stale problem', { ...s, capturedTabId: 5, problem: { code: 4408, text: 'x' } }, 'listening'],
    ['signed out (task P3-09b)', { ...s, signedIn: false }, 'signed-out'],
    ['signed out comes before the notice', { ...s, signedIn: false, acceptedVersion: undefined }, 'signed-out'],
    ['signed in', { ...s, signedIn: true }, 'ready'],
    ['listening goes on whatever the sign-in', { ...s, capturedTabId: 5, signedIn: false }, 'listening'],
  ];
  for (const [name, state, view] of cases) assert.equal(panelView(state), view, name);
});

test('flags are listed newest first, once each; hiding leaves Undo and keeps the count; a retracted flag goes', () => {
  const f = (id) => ({ id, quote: `q${id}`, fallacy: 'straw man', explanation: 'r', confidence: 0.86 });
  let list = addFlags([], [f(1), f(2)]);
  list = addFlags(list, [f(2), f(3)]);
  assert.deepEqual(list.map((x) => x.id), [3, 2, 1]);
  list = hide(list, 2);
  assert.deepEqual(list.map((x) => x.hidden), [false, true, false]);
  assert.equal(countLine(list, true), '3 so far', 'a hidden flag still counts');
  list = undo(list, 2);
  assert.equal(list[1].hidden, false);
  list = setVideo(list, 1, { replayable: true, start: 724, end: 728 });
  assert.deepEqual(list[2].video, { replayable: true, start: 724, end: 728 });
  list = retract(list, 3);
  assert.deepEqual(list.map((x) => x.id), [2, 1]);
  assert.equal(countLine(list, false), '2 this session');
});

test('confidence reads "Fairly sure" from 80% and "Less sure" from 70% to 79%, with the number', () => {
  const cases = [[0.7, 'Less sure · 70%', true], [0.74, 'Less sure · 74%', true], [0.794, 'Less sure · 79%', true],
    [0.796, 'Fairly sure · 80%', false], [0.8, 'Fairly sure · 80%', false], [0.86, 'Fairly sure · 86%', false], [1, 'Fairly sure · 100%', false]];
  for (const [value, text, lower] of cases) {
    const label = BluffLabels.confidenceLabel(value);
    assert.equal(label.text, text, String(value));
    assert.equal(label.lower, lower, String(value));
  }
  assert.equal(BluffLabels.LOWER_BELOW, 80);
  // A verified flag's label (task P3-13d) decides the word; the number stays beside it.
  const fields = (l) => [l.text, l.lower]; // labels.js runs in its own context, so compare its fields
  assert.deepEqual(fields(BluffLabels.confidenceLabel(0.58, 'fairly')), ['Fairly sure · 58%', false]);
  assert.deepEqual(fields(BluffLabels.confidenceLabel(0.91, 'less')), ['Less sure · 91%', true]);
  for (const user of ['page-b.js', 'panel.js']) assert.doesNotMatch(read(user), /confidenceLabel\(flag\.confidence\)/, `${user} passes the label`);
  // The page script draws the same dashed, hollow styling from the same flag.
  assert.match(read('page-b.js'), /classList\.toggle\('flag--lower', c\.lower\)/);
});

test('times read as the video time with Jump, or the time since listening started without it', () => {
  const { clock, timeLabel } = BluffLabels;
  assert.deepEqual([clock(0), clock(59.9), clock(724), clock(3754)], ['0:00', '0:59', '12:04', '1:02:34']);
  assert.deepEqual({ ...timeLabel({ video: { replayable: true, start: 724, end: 728 }, sinceStart: 40 }) }, { text: 'At 12:04 in the video', jump: true });
  assert.deepEqual({ ...timeLabel({ video: { replayable: false }, sinceStart: 192 }) }, { text: 'At 3:12 since you started', jump: false });
  assert.deepEqual({ ...timeLabel({ sinceStart: 5 }) }, { text: 'At 0:05 since you started', jump: false });
});

test('the monthly limit resets on the first of the next UTC month', () => {
  const cases = [
    ['2026-11-16T12:00:00Z', '1 December'],
    ['2026-12-31T23:59:59Z', '1 January'],
    ['2027-01-31T00:00:00Z', '1 February'],
    ['2026-11-30T23:30:00-02:00', '1 January'], // already 1 December in UTC, the API's period
  ];
  // Local time three hours behind UTC, so a version that read the local month would give the wrong date.
  class BehindUtc extends Date {
    getMonth() { return new Date(this.getTime() - 3 * 3600e3).getUTCMonth(); }
    getFullYear() { return new Date(this.getTime() - 3 * 3600e3).getUTCFullYear(); }
    getDate() { return new Date(this.getTime() - 3 * 3600e3).getUTCDate(); }
  }
  const { resetDate } = classic('labels.js', { Date: BehindUtc }).BluffLabels;
  for (const [when, expected] of cases) assert.equal(resetDate(Date.parse(when)), expected, when);
});

// A video element stand-in that records every property set and every call.
function fakeVideo({ currentTime = 0, paused = false } = {}) {
  const log = [];
  const state = { currentTime, paused, muted: false, volume: 1 };
  const video = new Proxy(state, {
    get(target, key) {
      if (key === 'play') return () => { log.push('play'); target.paused = false; return Promise.resolve(); };
      if (key === 'pause') return () => { log.push('pause'); target.paused = true; };
      if (key === 'muted' || key === 'volume') log.push(`read ${key}`);
      return target[key];
    },
    set(target, key, value) { log.push(`set ${String(key)}=${value}`); target[key] = value; return true; },
  });
  return { video, state, log };
}

test('a replay seeks to the quote, plays, pauses at its end, and goes back to exactly where the viewer was', () => {
  const { video, state, log } = fakeVideo({ currentTime: 872.25 });
  let ended = 0;
  const replay = BluffReplay.createReplay(video, { onEnd: () => { ended += 1; } });
  replay.open({ start: 724, end: 728.4 });
  assert.equal(state.currentTime, 724 - BluffReplay.LEAD_SECONDS);
  assert.equal(replay.backTime, 872.25);
  state.currentTime = 728.3;
  assert.equal(replay.tick(), true, 'still replaying before the end');
  state.currentTime = 728.4;
  assert.equal(replay.tick(), false);
  assert.equal(state.paused, true);
  assert.equal(ended, 1);
  replay.backToWhereIWas();
  assert.equal(state.currentTime, 872.25, 'the exact time from before the click');
  assert.equal(state.paused, false, 'playing again, as it was');
  assert.deepEqual(log, ['set currentTime=723.7', 'play', 'pause', 'set currentTime=872.25', 'play']);
});

test('keep watching plays on without seeking, × leaves the video alone, and nothing touches muted or volume', () => {
  const cases = [
    ['keep watching after the pause', (r, s) => { s.currentTime = 10; r.tick(); r.keepWatching(); }, ['set currentTime=4.7', 'play', 'pause', 'play']],
    ['keep watching during the replay', (r, s) => { s.currentTime = 7; r.keepWatching(); r.tick(); }, ['set currentTime=4.7', 'play']],
    ['close during the replay', (r, s) => { s.currentTime = 7; r.close(); s.currentTime = 11; r.tick(); }, ['set currentTime=4.7', 'play']],
    ['back when it was paused before', (r) => { r.backToWhereIWas(); }, ['set currentTime=4.7', 'play', 'set currentTime=100']],
    ['next flag keeps the first back time', (r) => { r.open({ start: 50, end: 52 }); r.backToWhereIWas(); }, ['set currentTime=4.7', 'play', 'set currentTime=49.7', 'play', 'set currentTime=100']],
  ];
  for (const [name, act, expected] of cases) {
    const { video, state, log } = fakeVideo({ currentTime: 100, paused: name.includes('paused before') || name.includes('next flag') });
    const replay = BluffReplay.createReplay(video);
    replay.open({ start: 5, end: 9 });
    act(replay, state);
    assert.deepEqual(log, expected, name);
    assert.ok(log.every((entry) => !/muted|volume/.test(entry)), `${name}: touched muted or volume`);
  }
  // The page script itself never names them either.
  for (const file of ['page-b.js', 'replay.js']) assert.doesNotMatch(read(file).replace(/\/\/.*$/gm, ''), /\.muted|\.volume/, file);
});

test('the video clock turns a wall time into the video\'s own time, through pauses, seeks and rate changes', () => {
  const t = BluffReplay.createTimeline();
  assert.equal(t.at(1000), null);
  t.record({ wall: 1000, time: 100, paused: false, rate: 1, src: 'a' });
  t.record({ wall: 5000, time: 104, paused: true, rate: 1, src: 'a' }); // paused at 104
  t.record({ wall: 9000, time: 300, paused: false, rate: 2, src: 'a' }); // sought to 300, playing at 2x
  t.record({ wall: 12000, time: 0, paused: false, rate: 1, src: 'b' }); // another video
  assert.deepEqual({ ...t.at(3500) }, { time: 102.5, src: 'a' });
  assert.deepEqual({ ...t.at(7000) }, { time: 104, src: 'a' });
  assert.deepEqual({ ...t.at(10000) }, { time: 302, src: 'a' });
  assert.equal(t.at(13000).src, 'b');
  const small = BluffReplay.createTimeline({ maxSamples: 3 });
  for (let i = 0; i < 5; i += 1) small.record({ wall: i * 1000, time: i, paused: false, rate: 1, src: 'a' });
  assert.equal(small.size, 3);
});

test('in full screen the B moves into a fullscreen container and hides when the video itself is full screen', () => {
  const doc = { name: 'html' };
  const container = { name: 'player' };
  const video = { name: 'video' };
  const isMedia = (el) => el === video;
  assert.equal(BluffReplay.hostParent(null, doc, isMedia), doc);
  assert.equal(BluffReplay.hostParent(container, doc, isMedia), container);
  assert.equal(BluffReplay.hostParent(video, doc, isMedia), null);
  assert.match(read('page-b.js'), /document\.addEventListener\('fullscreenchange', mount\)/);
});

test('audio seconds from the API become wall times from the frames\' send times', () => {
  const clock = createAudioClock();
  assert.equal(clock.wallAt(1), null);
  for (let n = 0; n <= 30; n += 1) clock.sent(n, 10000 + (n + 1) * 100 + (n >= 20 ? 500 : 0)); // a 0.5 s stall at frame 20
  assert.equal(clock.wallAt(0), 10000);
  assert.equal(clock.wallAt(1.05), 11050);
  assert.equal(clock.wallAt(2.5), 13000, 'after the stall');
  assert.equal(Math.round(clock.sinceStart(13100) * 10) / 10, 3.1, 'audio began one frame before the first send');
});

test('signed out, the panel signs in through Chrome\'s window and sends account creation to the website', () => {
  const html = read('panel.html');
  const view = html.split('id="signed-out"')[1].split('</div>')[0];
  assert.match(view, /id="sign-in"[^>]*>Sign in</);
  assert.match(view, /<a class="link" id="create-account" href="#" target="_blank">Create an account on the website<\/a>/);
  assert.match(read('panel.js'), /\$\('create-account'\)\.href = `\$\{SITE_URL\}\/sign-up`;/);
  // Sign-up never runs in Chrome's sign-in window (P3-02d): nothing in the extension asks for prompt=create.
  for (const file of ['panel.js', 'sign-in.js', 'pkce.js', 'signin-test.js']) assert.doesNotMatch(read(file), /prompt[=:]\s*['"]?create/, file);
  // One sign-in implementation, used by the panel and the test page.
  for (const file of ['panel.js', 'signin-test.js']) assert.match(read(file), /from '\.\/sign-in\.js'/, file);
  assert.match(read('sign-in.js'), /chrome\.storage\.session\.set\(\{ accessToken: body\.access_token, expiresAt: /, 'only the token and its expiry, in session storage');
  assert.doesNotMatch(read('sign-in.js'), /refresh_token\b[^)]*storage|storage[^;]*refresh_token/, 'no refresh token is kept');
});
