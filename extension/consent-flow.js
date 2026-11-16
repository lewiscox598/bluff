// Consent before listening (plan task 11; security item 7). Pure decisions, tested in Node by
// proxy/extension-consent.test.js; popup.js and offscreen.js do the rest.
//
// The flow: the popup shows the notice until this copy of Bluff has seen the API record the current
// version. Its "I understand" button starts listening and tells the offscreen document that the user has
// just accepted that version. When the API then answers ready with recorded: false, that document sends
// {type:'consent', version}, the API records it, and answers ready again with recorded: true. Only then is
// audio sent. Without a fresh "I understand" click, a ready with recorded: false stops everything and the
// popup shows the notice again (for example after a new notice version, or for another account).
import { CONSENT_VERSION } from './consent-version.js';

// What the popup shows. acceptedVersion: the version the API last confirmed, from chrome.storage.local.
// capturedTabId: the tab being listened to, or null. tabId: the popup's tab.
export function popupView({ acceptedVersion, capturedTabId, tabId }) {
  if (capturedTabId !== null && capturedTabId === tabId) return { view: 'listening', startEnabled: false };
  if (acceptedVersion !== CONSENT_VERSION) return { view: 'consent', startEnabled: false };
  return { view: 'idle', startEnabled: true };
}

// What the offscreen document does with the API's ready message. acceptedNow: the version the user has
// just accepted with "I understand" to start this session, or null for a plain start.
export function onReady(consent, acceptedNow) {
  if (consent?.recorded === true) return 'stream';
  if (acceptedNow === CONSENT_VERSION && consent?.version === CONSENT_VERSION) return 'send-consent';
  return 'consent-needed';
}
