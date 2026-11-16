// The popup (plan task 11). Shows the consent notice until the API has recorded the current version for
// this user, then a start button; while this tab is being listened to, a stop button. Starting and
// stopping are done by the service worker; this page only asks. Which view shows is decided by
// consent-flow.js, so the rule "no start before consent" is tested in Node.
import { CONSENT_VERSION } from './consent-version.js';
import { popupView } from './consent-flow.js';
import { SITE_URL } from './site-url.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['consent', 'idle', 'listening'];
let tabId = null;

for (const link of document.querySelectorAll('.privacy-link')) link.href = `${SITE_URL}/privacy`;
$('consent-version').textContent = CONSENT_VERSION;

function showTab(tab) {
  let host = '';
  try { host = new URL(tab?.url ?? '').hostname; } catch { /* no address for this tab */ }
  for (const el of document.querySelectorAll('.tab__title')) el.textContent = tab?.title ?? '';
  for (const el of document.querySelectorAll('.tab__host')) el.textContent = host;
}

async function render() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id ?? null;
  const [{ acceptedConsentVersion }, state] = await Promise.all([
    chrome.storage.local.get('acceptedConsentVersion'),
    chrome.runtime.sendMessage({ target: 'background', type: 'state', tabId }),
  ]);
  const { view, startEnabled } = popupView({ acceptedVersion: acceptedConsentVersion, capturedTabId: state?.capturedTabId ?? null, tabId });
  for (const id of VIEWS) $(id).hidden = id !== view;
  $('start').disabled = !startEnabled;
  $('accept').disabled = false;
  showTab(tab);
  $('problem').hidden = !state?.problem;
  $('problem').textContent = state?.problem ?? '';
}

async function ask(message) {
  for (const id of ['accept', 'start', 'stop']) $(id).disabled = true;
  await chrome.runtime.sendMessage({ target: 'background', tabId, ...message }).catch(() => {});
  await render();
}

// "I understand" starts listening, and the offscreen document sends the consent for this version when the
// API asks for it (consent-flow.js). A plain start carries no consent.
$('accept').addEventListener('click', () => ask({ type: 'start', acceptedNow: CONSENT_VERSION }));
$('start').addEventListener('click', () => ask({ type: 'start', acceptedNow: null }));
$('stop').addEventListener('click', () => ask({ type: 'stop' }));
chrome.storage.onChanged.addListener((changes) => { if ('acceptedConsentVersion' in changes) render(); });

render();
