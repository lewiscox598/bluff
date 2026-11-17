// Sharing a tab's audio (task P4-08; lib/capture.js), with stand-ins for the browser: no real capture and no
// audio device. One test per risk: the picker asked for the wrong thing; focus left to the shared tab; a share
// without sound, or of a window or screen, going ahead; a call tab going ahead; the video kept.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CALL_NAMES, PROBLEMS, SHARE_OPTIONS, ShareProblem, shareTab } from '../lib/capture.js';

function fakes({ surface = 'browser', audio = true, label = 'Debate: the bypass - YouTube', reject = null } = {}) {
  const log = [];
  const track = (kind) => ({ kind, label: kind === 'video' ? label : 'Tab audio', stopped: false, stop() { this.stopped = true; log.push(`stop ${kind}`); }, getSettings: () => ({ displaySurface: surface }) });
  const video = track('video');
  const sound = audio ? track('audio') : null;
  const stream = { getTracks: () => [video, sound].filter(Boolean), getVideoTracks: () => [video], getAudioTracks: () => (sound ? [sound] : []) };
  class Controller { setFocusBehavior(b) { log.push(`focus ${b}`); } }
  const mediaDevices = { getDisplayMedia: async (options) => { log.push(['ask', options]); if (reject) throw Object.assign(new Error(reject), { name: reject }); return stream; } };
  return { mediaDevices, Controller, log, video, sound };
}

test('it asks for a tab with its sound, never this page, a screen or system audio, and keeps the focus here', async () => {
  const f = fakes();
  const shared = await shareTab(f);
  const [, options] = f.log[0];
  assert.deepEqual({ ...options, controller: undefined }, { ...SHARE_OPTIONS, controller: undefined });
  assert.equal(options.video.displaySurface, 'browser');
  assert.equal(options.selfBrowserSurface, 'exclude');
  assert.equal(options.systemAudio, 'exclude');
  assert.equal(options.monitorTypeSurfaces, 'exclude');
  assert.ok(options.controller instanceof f.Controller);
  assert.equal(f.log[1], 'focus no-focus-change', 'straight after the share');
  assert.equal(shared.audio, f.sound);
  assert.equal(f.video.stopped, true, 'the video is not kept');
  assert.equal(f.sound.stopped, false);
});

test('no sound, a window or screen, a call, a cancelled picker or no support: a plain problem, and nothing kept', async () => {
  for (const [options, code] of [[{ audio: false }, 'no-audio'], [{ surface: 'window' }, 'not-a-tab'], [{ surface: 'monitor' }, 'not-a-tab'],
    [{ label: 'Weekly sync - Google Meet' }, 'call-site'], [{ label: 'Zoom Meeting' }, 'call-site'], [{ label: 'Chat | Microsoft Teams' }, 'call-site'],
    [{ reject: 'NotAllowedError' }, 'cancelled'], [{ reject: 'NotSupportedError' }, 'unsupported']]) {
    const f = fakes(options);
    await assert.rejects(shareTab(f), (e) => e instanceof ShareProblem && e.code === code && e.message === PROBLEMS[code], code);
    assert.ok([f.video, f.sound].filter(Boolean).every((t) => t.stopped || options.reject), `${code}: every track stopped`);
  }
  await assert.rejects(shareTab({ mediaDevices: {} }), (e) => e.code === 'unsupported');
  assert.match(PROBLEMS['no-audio'], /tick “Also share tab audio”/);
  assert.match(PROBLEMS['call-site'], /^Bluff doesn’t listen to live calls, where everyone would need to agree to being recorded\./);
});

test('call names, not ordinary pages', () => {
  for (const name of ['Google Meet', 'meet.google.com', 'Zoom Workplace', 'Microsoft Teams', 'Webex', 'Discord | #general', 'WhatsApp', 'Slack huddle']) assert.match(name, CALL_NAMES, name);
  for (const name of ['Debate: the bypass - YouTube', 'Prime Minister’s Questions - BBC iPlayer', 'Zoology lecture', 'Meeting notes - Google Docs']) assert.doesNotMatch(name, CALL_NAMES, name);
});
