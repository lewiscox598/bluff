// The side panel (tasks P3-12a and P3-12b). It belongs to one tab, given in its address
// (panel.html?tab=ID). It shows the consent notice until the API has recorded the current version, then
// Start; while that tab is being listened to, Stop and the flags, newest first. Jump replays a flag and
// opens its plain explanation; after Stop, "Let's break it down" groups the flags with their explanations
// and an overview, and takes questions. Everything stays in this page's memory until the panel closes:
// Bluff saves nothing. Starting and stopping are done by the service worker; which view shows, and the
// rules behind the breakdown and questions, are in panel-view.js, so they are tested in Node.
import { API_URL, apiUrl } from './api-url.js';
import { CONSENT_VERSION } from './consent-version.js';
import { SITE_URL } from './site-url.js';
import {
  accountLine, addFlags, breakdownLine, FILTERS, filterFlags, liveFlags, chatHistory, chatState, countLine, groupByType, hide, panelView, questionsLeftText, retract, reviewPayload,
  setVideo, suggestions, undo,
} from './panel-view.js';
import { createReviewClient } from './review-client.js';
import { CALL_SITE_REASON, isCallSite } from './call-sites.js';
import { FALLACY_NAMES, KIND_WINDOW_S, compareLines, matchMarks, patternLines, recordSession, roll } from './spot.js';
import { AI_LABEL, SHARE_DEFAULTS, markPng, cardParts, cardText, drawCard, drawSummary, summaryParts, summaryText } from './share.js';
import { signIn, signOut } from './sign-in.js';
import { RETRY_MS, authMessage, credentialFrom, needsRenewal } from './credentials.js';

// The test pass (a development copy) or the user's token, renewed silently first when near expiry, so a
// review connection opened late in a token's life still signs in (task P3-14). Null if neither.
// A failed silent renewal is not tried again for RETRY_MS, as the panel draws often.
let renewing = null;
let lastFailed = 0;
async function panelCredential() {
  const local = await chrome.storage.local.get('testPass');
  let session = await chrome.storage.session.get(['accessToken', 'expiresAt']);
  if (!local.testPass && session.accessToken && needsRenewal(session.expiresAt) && Date.now() - lastFailed > RETRY_MS) {
    renewing ??= signIn(false).catch(() => { lastFailed = Date.now(); }).finally(() => { renewing = null; });
    await renewing;
    session = await chrome.storage.session.get(['accessToken', 'expiresAt']);
  }
  return credentialFrom(local, session);
}

const { confidenceLabel, clock, resetDate, timeLabel, notRuling, noteNoun } = globalThis.BluffLabels;
const $ = (id) => document.getElementById(id);
const VIEWS = ['signed-out', 'consent', 'ready', 'listening', 'stopped', 'refusal', 'needs-click'];
const tabId = Number(new URLSearchParams(location.search).get('tab'));
const SVG = 'http://www.w3.org/2000/svg';
const MAX_QUESTIONS = 20;

let flags = [];
let current = null; // the last state from the service worker
let elapsed = 0; // seconds listened in this session
let ticker = null;

// Explanations, the breakdown and questions (task P3-12b), all in memory.
const explanations = new Map(); // flag id -> { status: 'loading' | 'done' | 'failed', text, fair, question }
let expandedId = null; // the flag whose explanation is open (state h)
let breakdownOpen = false;
// Moment cards and the summary (task P4-19): off until the wording is signed off (P4-19d); on only with
// chrome.storage.local shareCards: true. share: which menu is open, its last status line, and the text shown
// for copying by hand when the clipboard refused it.
let shareOn = false;
chrome.storage.local.get('shareCards').then(({ shareCards }) => { shareOn = shareCards === true; draw(); });
let share = { open: null, status: null, fallback: null };
let focusAfterDraw = null; // a selector to focus once draw() has rebuilt the list
// Spot it first (task P4-20): off unless chrome.storage.local spotItFirst is true. Marks live in memory for the
// session; only the pattern counts are kept (spotPatterns), unless spotPatternsOff.
let spot = { on: false, patternsOff: false, marks: [], nextMark: 1, picking: null, note: '', recorded: false, view: 'listening', confirmClear: false };
let patternsOpen = false;
chrome.storage.local.get(['spotItFirst', 'spotPatternsOff']).then(({ spotItFirst, spotPatternsOff }) => {
  spot.on = spotItFirst === true;
  spot.patternsOff = spotPatternsOff === true;
  draw();
});
// Each flag notes when the panel first saw it: the end of the window a mark can match.
const withArrival = (list) => list.map((f) => (f.arrivedAt === undefined ? { ...f, arrivedAt: f.sinceStart ?? elapsed } : f));
let overall = { status: 'idle', text: '' };
let chat = { log: [], questionsLeft: MAX_QUESTIONS, asking: false, problem: '' };

let reviewUrl = API_URL;
chrome.storage.local.get('useLocalApi').then(async ({ useLocalApi }) => { reviewUrl = await apiUrl(useLocalApi === true); });
let review = newReview();
function newReview() {
  return createReviewClient({
    open: () => new WebSocket(reviewUrl),
    getAuth: async () => authMessage(await panelCredential()),
    onQuestionsLeft: (n) => { if (Number.isInteger(n)) chat.questionsLeft = n; },
  });
}

for (const link of document.querySelectorAll('.privacy-link')) link.href = `${SITE_URL}/privacy`;
// Accounts are made on the website, in a normal tab (P3-02d): sign-up in Chrome's sign-in window lost the email.
$('create-account').href = `${SITE_URL}/sign-up`;
$('account-link').href = `${SITE_URL}/account`;
$('consent-version').textContent = CONSENT_VERSION;

function toWorker(message) {
  return chrome.runtime.sendMessage({ target: 'background', tabId, ...message }).catch(() => ({}));
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function icon(d) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function showTab(tab) {
  let host = '';
  try { host = new URL(tab?.url ?? '').hostname; } catch { /* no address for this tab */ }
  for (const el of document.querySelectorAll('.tab__title')) el.textContent = tab?.title ?? '';
  for (const el of document.querySelectorAll('.tab__host')) el.textContent = host;
}

const visible = () => flags.filter((f) => !f.hidden);
const payload = (list) => reviewPayload(list, (f) => timeLabel(f).text);

// --- Explanations ---

// The plain explanation of one flag, asked for once. While listening, the listening connection asks
// (through the service worker, shared with the page's B); afterwards, this panel's review connection.
async function explainOne(flag) {
  const known = explanations.get(flag.id);
  if (known && known.status !== 'failed') return known.status === 'done' ? known : null;
  explanations.set(flag.id, { status: 'loading' });
  draw();
  let found = null;
  try {
    if (current?.view === 'listening') found = await toWorker({ type: 'explain', id: flag.id });
    else found = (await review.explain(payload([flag]), false)).items?.find((i) => i.id === flag.id);
  } catch { /* the one-line reason shows instead */ }
  const done = found?.text ? doneExplanation(found) : null;
  explanations.set(flag.id, done ?? { status: 'failed' });
  draw();
  return done;
}

// A finished explanation, with the fair version and the question when they came (task P4-18).
function doneExplanation({ text, fair, question }) {
  return { status: 'done', text, fair: typeof fair === 'string' ? fair : null, question: typeof question === 'string' ? question : null };
}

// The fair version and the question to ask, under an explanation, when there are any (task P4-18).
function fairParts(flag) {
  const e = explanations.get(flag.id);
  if (e?.status !== 'done') return [];
  const parts = [];
  if (e.fair) parts.push(element('h4', 'explain__heading', 'At its strongest'), element('p', 'explain__fair', e.fair));
  if (e.question) parts.push(element('h4', 'explain__heading', 'A question to ask'), element('p', 'explain__question', e.question));
  return parts;
}

// The explanation, or "Explaining…" while it comes, or the one-line reason if it could not be had.
function explanationText(flag) {
  const e = explanations.get(flag.id);
  if (e?.status === 'done') return { text: e.text, loading: false };
  if (e?.status === 'loading') return { text: 'Explaining…', loading: true };
  return { text: flag.explanation, loading: false };
}

function jumpButton(flag) {
  const jump = element('button', 'button button--outline button--small');
  jump.type = 'button';
  jump.setAttribute('aria-label', `Jump to ${clock(flag.video.start)} in the video`);
  jump.append(icon('M3 8h9M8 4l4 4-4 4'), `Jump to ${clock(flag.video.start)}`);
  jump.addEventListener('click', () => {
    toWorker({ type: 'jump', id: flag.id });
    expandedId = flag.id;
    explainOne(flag);
    draw();
  });
  return jump;
}

function confidenceLine(flag) {
  const c = confidenceLabel(flag.confidence, flag.label);
  const p = element('p', 'flag__confidence');
  p.append(element('span', 'flag__marker'), c.text);
  return p;
}

// --- The list of flags (states c, d, e, f, h) ---

function flagItem(flag, newest) {
  if (flag.hidden) {
    const li = element('li', 'flag-hidden', 'Hidden. ');
    const undoButton = element('button', 'text-button', 'Undo');
    undoButton.type = 'button';
    undoButton.setAttribute('aria-label', `Undo hiding possible ${flag.fallacy}`);
    undoButton.addEventListener('click', () => { flags = undo(flags, flag.id); draw(); });
    li.append(undoButton);
    return li;
  }
  const c = confidenceLabel(flag.confidence, flag.label);
  const where = timeLabel(flag);
  const expanded = flag.id === expandedId;
  const li = element('li', `flag${c.lower ? ' flag--lower' : ''}${expanded ? ' flag--expanded' : newest ? ' flag--new' : ''}`);
  li.setAttribute('aria-label', `Possible ${flag.fallacy}${c.lower ? ', less sure' : ''}${expanded ? ', explained' : ''}`);
  const header = element('div', 'flag__header');
  const heading = element('div');
  const time = element('p', 'flag__time', where.text);
  if (expanded && where.jump) time.append(' · ', element('span', 'flag__jumped', 'Playing from here'));
  const title = element('h3', 'flag__title', 'Possible ');
  title.append(element('span', 'flag__name', flag.fallacy));
  heading.append(time, title);
  const dismiss = element('button', 'flag__dismiss');
  dismiss.type = 'button';
  dismiss.setAttribute('aria-label', 'Hide this flag');
  dismiss.append(icon('M4 4l8 8M12 4l-8 8'));
  dismiss.addEventListener('click', () => { flags = hide(flags, flag.id); if (expandedId === flag.id) expandedId = null; draw(); });
  header.append(heading, dismiss);
  const footer = element('div', 'flag__footer');
  footer.append(confidenceLine(flag));
  if (where.jump) footer.append(jumpButton(flag));
  const quote = element('blockquote', 'flag__quote', `“${flag.quote}”`);
  if (!expanded) {
    li.append(header, quote, element('p', 'flag__reason', flag.explanation), footer);
    return li;
  }
  // State h: the plain explanation, in place of the one-line reason.
  const box = element('div', 'explain');
  const e = explanationText(flag);
  const text = element('p', `explain__text${e.loading ? ' is-loading' : ''}`, e.text);
  text.setAttribute('aria-live', 'polite');
  const note = element('p', 'note', `${notRuling(flag)} `);
  const hideButton = element('button', 'text-button', 'Hide this');
  hideButton.type = 'button';
  hideButton.setAttribute('aria-expanded', 'true');
  hideButton.addEventListener('click', () => { expandedId = null; draw(); });
  note.append(hideButton);
  box.append(element('h4', 'explain__heading', 'What this means'), text, ...fairParts(flag), element('p', 'ai-label', AI_LABEL), note);
  if (shareOn && !e.loading) box.append(flagShare(flag));
  li.append(header, quote, box, footer);
  return li;
}

let flagFilter = 'all'; // task P4-22: all notes, the fallacies, or the other kinds
// The argument map (task P4-22d): the outline as it came while listening, in memory only, and the map made from it.
const MAX_OUTLINE = 200;
let outline = [];
let argMap = { status: 'idle', claims: [] }; // idle | loading | done | failed

async function makeMap() {
  argMap = { status: 'loading', claims: [] };
  draw();
  try {
    const result = await review.map(outline);
    argMap = { status: 'done', claims: Array.isArray(result?.claims) ? result.claims : [] };
  } catch { argMap = { status: 'failed', claims: [] }; }
  focusAfterDraw = '#arg-map-status';
  draw();
}

function drawMap() {
  const show = breakdownOpen && outline.length > 0;
  $('arg-map').hidden = !show;
  if (!show) return;
  $('arg-map-make').hidden = argMap.status === 'done';
  $('arg-map-make').disabled = argMap.status === 'loading';
  $('arg-map-status').textContent = { idle: '', loading: 'Bluff is mapping the argument…', done: argMap.claims.length ? '' : 'No argument to map in what Bluff heard.', failed: 'The map could not be made just now.' }[argMap.status];
  $('arg-map-claims').replaceChildren(...argMap.claims.map((c) => {
    const li = element('li', 'arg-map__claim');
    li.append(element('p', 'arg-map__text', c.claim));
    const part = (label, lines, empty) => {
      const p = element('p', 'arg-map__label', label);
      const ul = element('ul', 'arg-map__lines');
      ul.append(...(lines.length ? lines.map((l) => element('li', '', l)) : [element('li', 'arg-map__none', empty)]));
      return [p, ul];
    };
    li.append(...part('Reasons given', c.reasons ?? [], 'No reason given in what Bluff heard.'));
    if (c.objections?.length) li.append(...part('Objections raised', c.objections, ''));
    return li;
  }));
}

function drawFlags() {
  const listening = current?.view === 'listening';
  const show = ['listening', 'stopped', 'refusal'].includes(current?.view) && !breakdownOpen && !patternsOpen;
  $('flags-section').hidden = !show;
  const live = liveFlags(flags); // unsupported claims wait for the breakdown (P4-22)
  $('flags-count').textContent = countLine(live, listening);
  // "Possible weak steps" once a note of another kind is listed (task P4-22g).
  $('flags-heading').textContent = `Possible ${noteNoun(live, 2)}`;
  $('flags-empty').hidden = live.length > 0 || !listening;
  // The filter shows only once a note of another kind has come.
  const kinds = live.some((f) => f.family);
  $('flag-filter').hidden = !kinds;
  if (!kinds) flagFilter = 'all';
  $('flag-filter').replaceChildren(...FILTERS.map(([key, label]) => {
    const b = element('button', 'button button--outline button--small', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(flagFilter === key));
    b.addEventListener('click', () => { flagFilter = key; focusAfterDraw = `#flag-filter button[aria-pressed="true"]`; draw(); });
    return b;
  }));
  const shown = filterFlags(live, flagFilter);
  $('flags').replaceChildren(...shown.map((f, i) => flagItem(f, listening && i === 0)));
  $('listening-tab').hidden = live.length > 0;
}

// --- Let's break it down (states i, j, j1, j2) ---

async function openBreakdown() {
  breakdownOpen = true;
  draw();
  if (overall.status === 'loading' || overall.status === 'done') return;
  const list = visible();
  overall = { status: 'loading', text: '' };
  for (const f of list) if (explanations.get(f.id)?.status !== 'done') explanations.set(f.id, { status: 'loading' });
  draw();
  try {
    const result = await review.explain(payload(list), true);
    for (const item of result.items ?? []) if (item.text) explanations.set(item.id, doneExplanation(item));
    overall = result.overall ? { status: 'done', text: result.overall } : { status: 'failed', text: '' };
  } catch {
    overall = { status: 'failed', text: '' };
  }
  for (const f of list) if (explanations.get(f.id)?.status === 'loading') explanations.set(f.id, { status: 'failed' });
  draw();
}

function groupItem(flag) {
  const c = confidenceLabel(flag.confidence, flag.label);
  const where = timeLabel(flag);
  const item = element('div', `group__item${c.lower ? ' flag--lower' : ''}${flag.family === 'unsupported' ? ' flag--quiet' : ''}`);
  const e = explanationText(flag);
  const footer = element('div', 'flag__footer');
  footer.append(confidenceLine(flag));
  if (where.jump) footer.append(jumpButton(flag));
  item.append(element('p', 'flag__time', where.text), element('blockquote', 'flag__quote', `“${flag.quote}”`),
    element('p', `explain__text${e.loading ? ' is-loading' : ''}`, e.text), ...fairParts(flag), footer);
  return item;
}

async function askQuestion(raw) {
  const question = raw.trim().slice(0, 500);
  if (!question || chat.asking || chat.questionsLeft === 0) return;
  const history = chatHistory(chat.log);
  chat.log.push({ role: 'you', text: question });
  chat.asking = true;
  chat.problem = '';
  $('ask').value = '';
  draw();
  try {
    const answer = await review.ask(question, payload(visible()), history);
    chat.log.push({ role: 'bluff', text: answer.text });
  } catch (error) {
    if (error.code === 4413) {
      chat.questionsLeft = 0;
    } else {
      chat.log.pop(); // not answered, so not used up
      $('ask').value = question;
      chat.problem = 'Bluff could not answer just now. Try again in a moment.';
    }
  }
  chat.asking = false;
  draw();
}

function drawBreakdown() {
  const show = breakdownOpen && current?.view === 'stopped';
  $('breakdown-view').hidden = !show;
  if (!show) return;
  const list = visible();
  $('breakdown-line').textContent = breakdownLine(clock(elapsed), list, globalThis.BluffLabels);
  const o = $('overall');
  o.classList.toggle('is-loading', overall.status === 'loading');
  o.textContent = overall.status === 'done' ? overall.text
    : overall.status === 'loading' ? 'Bluff is writing an overview of these flags…'
      : 'The overview could not be written just now.';
  $('summary-share').replaceChildren(...(shareOn && overall.status !== 'loading' && list.length ? [summaryShare()] : []));
  $('groups').replaceChildren(...groupByType(list).map((g) => {
    const section = element('section', 'group');
    section.setAttribute('aria-label', `Possible ${g.fallacy}`);
    const heading = element('h2', 'group__heading', 'Possible ');
    heading.append(element('span', 'flag__name', g.fallacy), ` · ${g.flags.length} ${g.flags.length === 1 ? 'flag' : 'flags'}`);
    section.append(heading, ...g.flags.map(groupItem));
    return section;
  }));

  const state = chatState(chat.questionsLeft, chat.log);
  $('questions-left').textContent = questionsLeftText(chat.questionsLeft);
  $('chat-empty').hidden = state !== 'empty';
  $('suggestions').replaceChildren(...suggestions(list).map((text) => {
    const b = element('button', 'button button--outline button--small', text);
    b.type = 'button';
    b.disabled = chat.asking;
    b.addEventListener('click', () => askQuestion(text));
    return b;
  }));
  const entries = chat.log.map((m) => {
    const li = element('li', `chat__message chat__message--${m.role === 'you' ? 'you' : 'bluff'}`);
    li.append(element('span', 'chat__who', m.role === 'you' ? 'You' : 'Bluff (AI)'), m.text);
    return li;
  });
  if (chat.asking) {
    const li = element('li', 'chat__message chat__message--bluff is-loading');
    li.append(element('span', 'chat__who', 'Bluff (AI)'), 'Answering…');
    entries.push(li);
  }
  $('chat-log').replaceChildren(...entries);
  $('chat-log').hidden = entries.length === 0;
  const noneLeft = state === 'none-left';
  $('chat-problem').hidden = !noneLeft && !chat.problem;
  $('chat-problem').textContent = noneLeft
    ? `You have used this session’s ${MAX_QUESTIONS} questions. The flags and explanations stay here until you close the panel.`
    : chat.problem;
  $('ask').disabled = noneLeft || chat.asking;
  $('ask-button').disabled = noneLeft || chat.asking;
}

function draw() {
  drawFlags();
  drawBreakdown();
  drawSpot();
  drawMap();
  if (current?.view === 'stopped') $('stopped').hidden = breakdownOpen || patternsOpen;
  // The patterns view draws after reading storage, and moves the focus itself.
  if (focusAfterDraw && !patternsOpen) { document.querySelector(focusAfterDraw)?.focus(); focusAfterDraw = null; }
}

// --- Spot it first and your patterns (task P4-20) ---

// A mark at this moment, from the button or the keyboard shortcut (task P4-20d). The shortcut leaves the focus
// where it is (the person may be in the video); the button keeps it on itself.
function markMoment(fromButton) {
  if (!spot.on || current?.view !== 'listening') return;
  const id = spot.nextMark;
  spot.nextMark += 1;
  spot.marks.push({ id, at: elapsed, kind: null });
  spot.picking = id;
  spot.note = `Marked at ${clock(elapsed)}. Which kind, if you know?`;
  setTimeout(() => { if (spot.picking === id) { spot.picking = null; draw(); } }, KIND_WINDOW_S * 1000);
  if (fromButton) focusAfterDraw = '#spot .spot__mark';
  draw();
}

function drawSpot() {
  const listening = current?.view === 'listening';
  $('spot').hidden = !(spot.on && listening);
  $('patterns-link-stopped').hidden = !spot.on;
  if (spot.on && listening) {
    const mark = element('button', 'button button--outline spot__mark', 'I heard one');
    mark.type = 'button';
    mark.setAttribute('aria-keyshortcuts', 'Alt+Shift+B');
    mark.addEventListener('click', () => markMoment(true));
    const note = element('p', 'spot__note', spot.note);
    note.setAttribute('role', 'status');
    const parts = [mark, note];
    if (spot.picking !== null) {
      const picker = element('div', 'spot__kinds');
      picker.setAttribute('role', 'group');
      picker.setAttribute('aria-label', 'Which kind of weak step, if you know');
      const choose = (kind) => {
        const m = spot.marks.find((x) => x.id === spot.picking);
        if (m) m.kind = kind;
        spot.note = kind ? `Marked at ${clock(m.at)}: possible ${kind}.` : `Marked at ${clock(m.at)}.`;
        spot.picking = null;
        focusAfterDraw = '#spot .spot__mark';
        draw();
      };
      for (const name of [...FALLACY_NAMES, null]) {
        const b = element('button', 'button button--outline button--small', name ?? 'Not sure');
        b.type = 'button';
        b.addEventListener('click', () => choose(name));
        picker.append(b);
      }
      picker.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); choose(null); } });
      parts.push(picker);
    }
    $('spot').replaceChildren(...parts);
  }
  // You and Bluff, after listening.
  const compare = spot.on && breakdownOpen && spot.marks.length > 0;
  $('spot-compare').replaceChildren();
  if (compare) {
    const lines = compareLines(matchMarks(spot.marks, flags), flags, spot.marks, clock);
    const list = element('ul', 'spot__compare');
    list.append(...lines.map((l) => element('li', `spot__line spot__line--${l.kind}`, l.text)));
    $('spot-compare').append(element('h2', 'subheading', 'You and Bluff'), list);
  }
  // Your patterns.
  $('patterns-view').hidden = !patternsOpen;
  if (patternsOpen) drawPatterns();
}

// Records the session's counts once, when listening stops (unless patterns are off).
async function recordPatterns() {
  if (!spot.on || spot.patternsOff || spot.recorded) return;
  spot.recorded = true;
  const { spotPatterns } = await chrome.storage.local.get('spotPatterns');
  const next = recordSession(spotPatterns, matchMarks(spot.marks, flags), flags, Date.now());
  await chrome.storage.local.set({ spotPatterns: next });
}

async function drawPatterns() {
  const { spotPatterns } = await chrome.storage.local.get('spotPatterns');
  const lines = spot.patternsOff ? [] : patternLines(roll(spotPatterns, Date.now()));
  $('patterns-list').replaceChildren(...(spot.patternsOff
    ? [element('li', 'patterns__line', 'Patterns are off: nothing is being kept.')]
    : lines.length ? lines.map((l) => element('li', 'patterns__line', l.text))
      : [element('li', 'patterns__line', 'Nothing yet. Press “I heard one” while you listen, and your patterns build up here.')]));
  const button = (text, run, primary = false) => {
    const b = element('button', `button ${primary ? 'button--primary' : 'button--outline'} button--small`, text);
    b.type = 'button';
    b.addEventListener('click', run);
    return b;
  };
  const actions = spot.confirmClear
    ? [element('p', 'patterns__confirm', 'Clear every count? This cannot be undone.'),
      button('Yes, clear them', async () => { await chrome.storage.local.remove('spotPatterns'); spot.confirmClear = false; focusAfterDraw = '#patterns-back'; draw(); }, true),
      button('Keep them', () => { spot.confirmClear = false; focusAfterDraw = '#patterns-actions button'; draw(); })]
    : [button('Clear my patterns', () => { spot.confirmClear = true; focusAfterDraw = '#patterns-actions button:last-of-type'; draw(); }),
      button(spot.patternsOff ? 'Keep my patterns' : 'Stop keeping patterns', async () => {
        spot.patternsOff = !spot.patternsOff;
        await chrome.storage.local.set({ spotPatternsOff: spot.patternsOff });
        if (spot.patternsOff) await chrome.storage.local.remove('spotPatterns');
        focusAfterDraw = '#patterns-actions button:last-of-type';
        draw();
      })];
  $('patterns-actions').replaceChildren(...actions);
  if (focusAfterDraw) { document.querySelector(focusAfterDraw)?.focus(); focusAfterDraw = null; }
}

for (const opener of document.querySelectorAll('[data-open-patterns]')) {
  opener.addEventListener('click', () => { patternsOpen = true; breakdownOpen = false; spot.confirmClear = false; focusAfterDraw = '#patterns-back'; draw(); });
}
$('arg-map-make').addEventListener('click', makeMap);
$('patterns-back').addEventListener('click', () => { patternsOpen = false; focusAfterDraw = '#patterns-link-stopped button'; draw(); });

// --- Sharing (task P4-19) ---

// The share control for one flag ('flag-<id>') or the summary ('summary'). make() gives { text, image }:
// the text, and a function drawing the image on a canvas. Built afresh on each draw, so its state is in share.
function shareControl(key, label, make) {
  const box = element('div', 'share');
  box.dataset.share = key;
  const toggle = element('button', 'button button--outline button--small share__toggle', label);
  toggle.type = 'button';
  const open = share.open === key;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.addEventListener('click', () => {
    share = { open: open ? null : key, status: null, fallback: null };
    focusAfterDraw = open ? `[data-share="${key}"] .share__toggle` : `[data-share="${key}"] .share__actions button`;
    draw();
  });
  box.append(toggle);
  if (open) {
    const actions = element('div', 'share__actions');
    actions.setAttribute('role', 'group');
    actions.setAttribute('aria-label', label);
    const action = (text, run) => {
      const b = element('button', 'button button--outline button--small', text);
      b.type = 'button';
      b.addEventListener('click', () => run().then((status) => {
        share = { ...share, status: status.text, fallback: status.fallback ?? null };
        focusAfterDraw = status.fallback ? `[data-share="${key}"] .share__fallback` : `[data-share="${key}"] .share__actions button`;
        draw();
      }));
      return b;
    };
    const { text, image } = make();
    // Every image carries the machine-readable AI marking (task L-02).
    const png = () => new Promise((resolve) => image(document.createElement('canvas')).toBlob(resolve, 'image/png'))
      .then(async (blob) => new Blob([markPng(new Uint8Array(await blob.arrayBuffer()))], { type: 'image/png' }));
    if (SHARE_DEFAULTS.formats.includes('text')) {
      actions.append(action('Copy text', () => navigator.clipboard.writeText(text)
        .then(() => ({ text: 'Copied the text.' }), () => ({ text: 'Copying was not allowed here. The text is below, selected, to copy yourself.', fallback: text }))));
    }
    if (SHARE_DEFAULTS.formats.includes('image')) {
      actions.append(action('Copy image', () => png().then((blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]))
        .then(() => ({ text: 'Copied the image.' }), () => ({ text: 'The image could not be copied here. Use Save image instead.' }))));
      actions.append(action('Save image', () => png().then((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `bluff-${key}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        return { text: 'Saved the image to your downloads.' };
      }, () => ({ text: 'The image could not be made just now.' }))));
    }
    const status = element('p', 'share__status', share.status ?? '');
    status.setAttribute('role', 'status');
    box.append(actions, status);
    if (share.fallback) {
      const area = element('textarea', 'share__fallback');
      area.readOnly = true;
      area.value = share.fallback;
      area.setAttribute('aria-label', 'The text to copy');
      area.addEventListener('focus', () => area.select());
      box.append(area);
    }
  }
  return box;
}

function flagShare(flag) {
  return shareControl(`moment-${flag.id}`, 'Share this moment', () => {
    const parts = cardParts(flag, explanations.get(flag.id), current?.tab, globalThis.BluffLabels);
    return { text: cardText(parts), image: (canvas) => drawCard(canvas, parts) };
  });
}

function summaryShare() {
  return shareControl('summary', 'Share the summary', () => {
    const summary = summaryParts(visible(), explanations, overall.status === 'done' ? overall.text : null, current?.tab, globalThis.BluffLabels);
    return { text: summaryText(summary), image: (canvas) => drawSummary(canvas, summary) };
  });
}

function tick() {
  $('elapsed').textContent = clock(elapsed);
}

async function render() {
  const [{ acceptedConsentVersion }, state, credential] = await Promise.all([chrome.storage.local.get('acceptedConsentVersion'), toWorker({ type: 'state' }), panelCredential()]);
  const signedIn = credential !== null;
  // Who is signed in (task P3-16): from chrome.storage.session only; never sent anywhere or logged.
  const { account = null } = await chrome.storage.session.get('account');
  const line = accountLine({ signedInWithToken: Boolean(credential?.token), account });
  $('account-line').hidden = line.hidden;
  $('account-text').textContent = line.text;
  const capturedTabId = state?.capturedTabId ?? null;
  if (capturedTabId === tabId && Array.isArray(state.flags)) {
    flags = withArrival(addFlags(flags, state.flags.slice().sort((a, b) => a.id - b.id)));
    if (typeof state.elapsed === 'number') elapsed = state.elapsed;
  }
  const view = panelView({
    acceptedVersion: acceptedConsentVersion, capturedTabId, tabId, granted: Boolean(state?.granted), problem: state?.problem ?? null, hasFlags: flags.length > 0, signedIn,
  });
  if (view !== 'stopped') breakdownOpen = false;
  if (current?.view === 'listening' && view !== 'listening') recordPatterns();
  if (view !== 'stopped') patternsOpen = false;
  current = { ...state, view };
  for (const id of VIEWS) $(id).hidden = id !== view;
  // A live call or meeting site (task L-01): explained, and Start stays off. The service worker refuses too.
  const callSite = isCallSite(state?.tab?.url);
  $('call-site').hidden = !callSite;
  $('call-site').textContent = callSite ? `${CALL_SITE_REASON} This tab is a call or meeting site, so Bluff won’t start here.` : '';
  $('start').disabled = view !== 'ready' || callSite;
  for (const id of ['accept', 'stop', 'restart']) $(id).disabled = false;
  $('breakdown').disabled = visible().length === 0;
  showTab(state?.tab);
  $('refusal-text').textContent = `Bluff stopped: ${state?.problem?.text ?? ''} Listening is available again on ${resetDate(Date.now())}.`;
  // Other refusals show as a line under the view, in the words the service worker gives.
  const other = state?.problem && view !== 'refusal' && view !== 'listening' ? state.problem.text : '';
  $('problem').hidden = !other;
  $('problem').textContent = other ? `Bluff stopped: ${other}` : '';
  $('stopped-after').textContent = elapsed ? `Stopped after ${clock(elapsed)}` : 'Stopped';
  clearInterval(ticker);
  if (view === 'listening') { tick(); ticker = setInterval(() => { elapsed += 1; tick(); }, 1000); }
  draw();
}

// A new session starts with nothing from the last one, and a new review connection with its own questions.
async function start(acceptedNow) {
  for (const id of ['accept', 'start', 'restart']) $(id).disabled = true;
  const result = await toWorker({ type: 'start', acceptedNow });
  if (result?.started) {
    flags = [];
    elapsed = 0;
    spot = { ...spot, marks: [], nextMark: 1, picking: null, note: '', recorded: false, confirmClear: false };
    outline = [];
    argMap = { status: 'idle', claims: [] };
    explanations.clear();
    expandedId = null;
    overall = { status: 'idle', text: '' };
    chat = { log: [], questionsLeft: MAX_QUESTIONS, asking: false, problem: '' };
    review.close();
    review = newReview();
  }
  await render();
}

// "I understand" starts listening, and the offscreen document sends the consent for this version when the
// API asks for it (consent-flow.js). A plain start carries no consent.
$('accept').addEventListener('click', () => start(CONSENT_VERSION));
$('start').addEventListener('click', () => start(null));
$('restart').addEventListener('click', () => start(null));
$('stop').addEventListener('click', async () => { $('stop').disabled = true; await toWorker({ type: 'stop' }); await render(); });
$('breakdown').addEventListener('click', () => openBreakdown());
// Sign out of the extension only (task P3-16): listening stops, the stored token and address go, and the
// panel shows the signed-out view.
$('sign-out').addEventListener('click', async () => {
  $('sign-out').disabled = true;
  if (current?.capturedTabId !== null && current?.capturedTabId !== undefined) await toWorker({ type: 'stop' });
  await signOut();
  $('sign-out').disabled = false;
  render();
});

$('sign-in').addEventListener('click', async () => {
  $('sign-in').disabled = true;
  $('sign-in-problem').hidden = true;
  try {
    await signIn(true);
  } catch {
    $('sign-in-problem').textContent = 'Sign-in did not complete. Please try again.';
    $('sign-in-problem').hidden = false;
  }
  $('sign-in').disabled = false;
  await render();
});
$('back').addEventListener('click', () => { breakdownOpen = false; draw(); });
$('ask-button').addEventListener('click', () => askQuestion($('ask').value));
$('ask').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); askQuestion($('ask').value); }
});
chrome.storage.onChanged.addListener((changes) => { if ('acceptedConsentVersion' in changes) render(); });

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target !== 'panel' || message.tabId !== tabId) return false;
  if (message.type === 'changed') render();
  if (message.type === 'flags' && Array.isArray(message.flags)) { flags = withArrival(addFlags(flags, message.flags)); draw(); }
  if (message.type === 'flag-times') { flags = flags.map((f) => (f.id === message.id ? { ...f, sinceStart: message.sinceStart } : f)); draw(); }
  if (message.type === 'flag-video') { flags = setVideo(flags, message.id, message.video); draw(); }
  if (message.type === 'retract') { flags = retract(flags, message.id); draw(); }
  if (message.type === 'spot-mark') markMoment(false);
  if (message.type === 'outline' && Array.isArray(message.claims)) outline = [...outline, ...message.claims].slice(-MAX_OUTLINE);
  // The page's B wants a flag explained after listening has stopped: this panel holds the flags.
  if (message.type === 'explain-request') {
    const flag = flags.find((f) => f.id === message.id);
    if (!flag) { sendResponse({ text: null }); return false; }
    explainOne(flag).then((done) => sendResponse(done ? { text: done.text, fair: done.fair, question: done.question } : { text: null }), () => sendResponse({ text: null }));
    return true;
  }
  return false;
});

// While this port is open the page knows the panel is showing, so new flags count as seen here. The
// service worker may restart, which closes the port: open it again.
function connect() {
  const port = chrome.runtime.connect({ name: `panel:${tabId}` });
  port.onDisconnect.addListener(() => setTimeout(connect, 1000));
}
connect();
render();
