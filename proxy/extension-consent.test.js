// Consent in the extension (plan task 11; security item 7). The popup offers no start until the API has
// recorded the current notice version, the offscreen document sends consent only after a fresh
// "I understand", and the notice says what security item 7 requires.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onReady, popupView } from '../extension/consent-flow.js';
import { CONSENT_VERSION } from '../extension/consent-version.js';

const read = (file) => readFileSync(new URL(`../extension/${file}`, import.meta.url), 'utf8');

test('the popup offers start only once the current version is recorded, and stop only on the captured tab', () => {
  const cases = [
    [{ acceptedVersion: undefined, capturedTabId: null, tabId: 1 }, { view: 'consent', startEnabled: false }],
    [{ acceptedVersion: 'draft-1999-01-01', capturedTabId: null, tabId: 1 }, { view: 'consent', startEnabled: false }],
    [{ acceptedVersion: CONSENT_VERSION, capturedTabId: null, tabId: 1 }, { view: 'idle', startEnabled: true }],
    [{ acceptedVersion: CONSENT_VERSION, capturedTabId: 1, tabId: 1 }, { view: 'listening', startEnabled: false }],
    [{ acceptedVersion: CONSENT_VERSION, capturedTabId: 2, tabId: 1 }, { view: 'idle', startEnabled: true }],
  ];
  for (const [state, expected] of cases) assert.deepEqual(popupView(state), expected, JSON.stringify(state));
  // In the page itself the start button starts disabled, so it stays unusable if the script never runs.
  assert.match(read('popup.html'), /<button class="button button--primary" id="start" type="button" disabled>/);
});

test('the offscreen document streams only on recorded consent, and sends consent only after "I understand"', () => {
  const recorded = { version: CONSENT_VERSION, recorded: true };
  const missing = { version: CONSENT_VERSION, recorded: false };
  const cases = [
    [recorded, null, 'stream'],
    [recorded, CONSENT_VERSION, 'stream'],
    [missing, CONSENT_VERSION, 'send-consent'],
    [missing, null, 'consent-needed'], // a plain start must not consent on the user's behalf
    [missing, 'draft-1999-01-01', 'consent-needed'],
    [{ version: 'draft-2999-01-01', recorded: false }, CONSENT_VERSION, 'consent-needed'], // the API asks for another version
    [undefined, CONSENT_VERSION, 'consent-needed'], // an API that says nothing about consent
  ];
  for (const [consent, acceptedNow, expected] of cases) assert.equal(onReady(consent, acceptedNow), expected, JSON.stringify([consent, acceptedNow]));
});

test('the notice names what is sent, to whom, and that ElevenLabs keeps it, as draft wording with a privacy link', () => {
  const html = read('popup.html');
  const notice = html.split('id="consent"')[1].split('</div>')[0];
  const draft = [...notice.matchAll(/<p class="copy" data-draft="legal">([^<]*)<\/p>/g)].map((m) => m[1]).join(' ');
  for (const words of ['audio of the tab', 'ElevenLabs', 'Anthropic', 'US companies', 'other people’s voices', 'keeps the audio and transcripts']) {
    assert.ok(draft.includes(words), words);
  }
  assert.match(notice, /id="accept"[^>]*>I understand</);
  assert.match(notice, /class="link privacy-link"/);
  assert.match(read('popup.js'), /link\.href = `\$\{SITE_URL\}\/privacy`/);
  const manifest = JSON.parse(read('manifest.json'));
  assert.equal(manifest.action.default_popup, 'popup.html');
  assert.doesNotMatch(read('background.js'), /action\.onClicked/, 'with a popup, starting is only through it');
});
