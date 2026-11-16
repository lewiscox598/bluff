// Consent in the extension (plan task 11; security item 7), now in the side panel (task P3-12a). The panel
// offers no start until the API has recorded the current notice version, the offscreen document sends
// consent only after a fresh "I understand", and the notice says what security item 7 requires.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onReady } from '../extension/consent-flow.js';
import { CONSENT_VERSION } from '../extension/consent-version.js';
import { panelView } from '../extension/panel-view.js';

const read = (file) => readFileSync(new URL(`../extension/${file}`, import.meta.url), 'utf8');

test('the panel offers start only once the current version is recorded, and stop only on the captured tab', () => {
  const base = { capturedTabId: null, tabId: 1, granted: true, problem: null, hasFlags: false };
  const cases = [
    [{ ...base, acceptedVersion: undefined }, 'consent'],
    [{ ...base, acceptedVersion: 'draft-1999-01-01' }, 'consent'],
    [{ ...base, acceptedVersion: CONSENT_VERSION }, 'ready'],
    [{ ...base, acceptedVersion: CONSENT_VERSION, capturedTabId: 1 }, 'listening'],
    [{ ...base, acceptedVersion: CONSENT_VERSION, capturedTabId: 2 }, 'ready'],
    [{ ...base, acceptedVersion: undefined, granted: false }, 'consent'], // the notice comes before anything else
  ];
  for (const [state, expected] of cases) assert.equal(panelView(state), expected, JSON.stringify(state));
  // In the page itself the start button starts disabled, so it stays unusable if the script never runs.
  assert.match(read('panel.html'), /<button class="button button--primary" id="start" type="button" disabled>/);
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
  const html = read('panel.html');
  const notice = html.split('id="consent"')[1].split('</div>')[0];
  const draft = [...notice.matchAll(/<p class="copy" data-draft="legal">([^<]*)<\/p>/g)].map((m) => m[1]).join(' ');
  for (const words of ['audio of the tab', 'ElevenLabs', 'Anthropic', 'US companies', 'other people’s voices', 'keeps the audio and transcripts']) {
    assert.ok(draft.includes(words), words);
  }
  assert.match(notice, /id="accept"[^>]*>I understand</);
  assert.match(notice, /class="link privacy-link"/);
  assert.match(read('panel.js'), /link\.href = `\$\{SITE_URL\}\/privacy`/);
  assert.match(read('panel.js'), /start\(CONSENT_VERSION\)/, '"I understand" starts with the accepted version');
  assert.match(read('panel.js'), /\$\('start'\)\.addEventListener\('click', \(\) => start\(null\)\)/, 'a plain start carries no consent');
});
