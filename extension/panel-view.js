// The side panel's decisions (task P3-12a, design 09-side-panel.html states a to g). Pure functions, tested
// in Node by proxy/extension-panel.test.js; panel.js draws what they decide.
import { CONSENT_VERSION } from './consent-version.js';

export const LIMIT_REACHED = 4408;

// Which view the panel shows for its tab.
// acceptedVersion: the consent version the API last confirmed (chrome.storage.local).
// capturedTabId: the tab being listened to, or null. tabId: the panel's own tab.
// granted: Chrome lets Bluff capture this tab, because the icon was clicked on it and the page has not
// loaded anew since (activeTab). problem: the last refusal for this tab, { code, text }, or null.
// hasFlags: the panel still holds flags from a session that ended.
export function panelView({ acceptedVersion, capturedTabId, tabId, granted, problem, hasFlags }) {
  if (capturedTabId !== null && capturedTabId === tabId) return 'listening';
  if (problem?.code === LIMIT_REACHED) return 'refusal';
  if (acceptedVersion !== CONSENT_VERSION) return 'consent';
  if (!granted) return 'needs-click';
  if (hasFlags) return 'stopped';
  return 'ready';
}

// The panel's list of flags, newest first. Each entry: the flag as the API sent it (id, quote, fallacy,
// explanation, confidence), sinceStart, and later video: { start, end, replayable } from the page, and
// hidden when the viewer hid it. These return new arrays and leave their input alone.
export function addFlags(list, flags) {
  const known = new Set(list.map((f) => f.id));
  const fresh = flags.filter((f) => !known.has(f.id)).map((f) => ({ ...f, hidden: false }));
  return [...fresh.reverse(), ...list];
}

export const retract = (list, id) => list.filter((f) => f.id !== id);
export const setVideo = (list, id, video) => list.map((f) => (f.id === id ? { ...f, video } : f));
export const hide = (list, id) => list.map((f) => (f.id === id ? { ...f, hidden: true } : f));
export const undo = (list, id) => list.map((f) => (f.id === id ? { ...f, hidden: false } : f));

// Hidden flags still count: the heading says how many were found.
export function countLine(list, listening) {
  return `${list.length} ${listening ? 'so far' : 'this session'}`;
}
