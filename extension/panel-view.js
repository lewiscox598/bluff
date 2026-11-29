// The side panel's decisions (task P3-12a, design 09-side-panel.html states a to g). Pure functions, tested
// in Node by proxy/extension-panel.test.js; panel.js draws what they decide.
import { CONSENT_VERSION } from './consent-version.js';

export const LIMIT_REACHED = 4408;

// Which view the panel shows for its tab.
// acceptedVersion: the consent version the API last confirmed (chrome.storage.local).
// capturedTabId: the tab being listened to, or null. tabId: the panel's own tab.
// granted: Chrome lets Bluff capture this tab, because the icon was clicked on it and the page has not
// loaded anew since (activeTab). problem: the last refusal for this tab, { code, text }, or null.
// hasFlags: the panel still holds flags from a session that ended. signedIn: false when the extension
// holds no unexpired sign-in token (task P3-09b); then the panel offers Sign in and Create an account.
export function panelView({ acceptedVersion, capturedTabId, tabId, granted, problem, hasFlags, signedIn }) {
  if (capturedTabId !== null && capturedTabId === tabId) return 'listening';
  if (problem?.code === LIMIT_REACHED) return 'refusal';
  if (signedIn === false) return 'signed-out';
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

// --- Explanations, "Let's break it down" and questions (task P3-12b) ---

// The API takes at most 16 KB a message (MAX_MESSAGE_BYTES in proxy/api.js) and 30 flags a request, with
// quotes and reasons up to 600 characters and context up to 700 (proxy/review.js). The flags go newest
// first and get at most REVIEW_BYTES, which leaves room for a question and its short history (chatHistory).
// If they would be bigger, the oldest flags lose their context first, then their reason, then the oldest
// flags are left out.
export const MAX_REVIEW_FLAGS = 30;
export const REVIEW_BYTES = 11000;
const clip = (text, max) => (typeof text === 'string' && text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function reviewPayload(list, at = () => undefined, budget = REVIEW_BYTES) {
  const flags = list.slice(0, MAX_REVIEW_FLAGS).map((f) => ({
    id: f.id, fallacy: f.fallacy, quote: clip(f.quote, 600), reason: clip(f.explanation, 600), confidence: f.confidence,
    at: clip(at(f), 40), context: clip(f.context, 700),
  }));
  const size = () => new TextEncoder().encode(JSON.stringify(flags)).length;
  for (const field of ['context', 'reason']) {
    for (let i = flags.length - 1; i >= 0 && size() > budget; i -= 1) delete flags[i][field];
  }
  while (flags.length > 1 && size() > budget) flags.pop();
  return flags;
}

// The earlier messages sent with a question: the last four, each at most 800 characters.
export function chatHistory(log) {
  return log.slice(-4).map(({ role, text }) => ({ role, text: clip(text, 800) }));
}

// The breakdown's groups: one per fallacy, in the order they first appear in the list (newest first).
export function groupByType(list) {
  const groups = new Map();
  for (const f of list) {
    if (!groups.has(f.fallacy)) groups.set(f.fallacy, []);
    groups.get(f.fallacy).push(f);
  }
  return [...groups].map(([fallacy, flags]) => ({ fallacy, flags, heading: `Possible ${fallacy} · ${flags.length} ${flags.length === 1 ? 'flag' : 'flags'}` }));
}

// "18:40 of listening · 3 possible fallacies of 3 types", or "weak steps" once another kind is in the list.
// labels: globalThis.BluffLabels (labels.js), the one source of that wording.
export function breakdownLine(listened, list, labels) {
  const types = new Set(list.map((f) => f.fallacy)).size;
  return `${listened} of listening · ${list.length} possible ${labels.noteNoun(list)} of ${types} ${types === 1 ? 'type' : 'types'}`;
}

// The question box: before the first question, after some, or with none left.
export function chatState(questionsLeft, log) {
  if (questionsLeft === 0) return 'none-left';
  return log.length ? 'answered' : 'empty';
}
export const questionsLeftText = (n) => `${n} ${n === 1 ? 'question' : 'questions'} left`;
// Three suggested questions (design 09 state j); the first names the newest flag's fallacy.
export function suggestions(list) {
  return [`Why is this a ${list[0]?.fallacy ?? 'possible fallacy'}?`, 'What would a fair version sound like?', 'Which flag matters most?'];
}

// The account line in the panel's footer (task P3-16, design 02-popup.html "signed in"): shown only when the
// user is signed in with a token, not with a development copy's test pass. account: the email, or null.
export function accountLine({ signedInWithToken, account }) {
  if (!signedInWithToken) return { hidden: true, text: '' };
  return { hidden: false, text: account ? `Signed in as ${account}` : 'Signed in' };
}

// Other kinds of note (task P4-22). Unsupported claims show only in "Let's break it down" at first, where they
// read less like an accusation; everything else shows live. The filter: all notes, the twelve fallacies, or the
// other kinds.
export const liveFlags = (list) => list.filter((f) => f.family !== 'unsupported');
export const FILTERS = [['all', 'All'], ['fallacies', 'Fallacies'], ['other', 'Other notes']];
export function filterFlags(list, filter) {
  if (filter === 'fallacies') return list.filter((f) => !f.family);
  if (filter === 'other') return list.filter((f) => Boolean(f.family));
  return list;
}
