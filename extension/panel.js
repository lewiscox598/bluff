// The side panel (task P3-12a). It belongs to one tab, given in its address (panel.html?tab=ID). It shows
// the consent notice until the API has recorded the current version, then Start; while that tab is being
// listened to, Stop and the flags, newest first. The flags stay here until the panel closes: Bluff saves
// nothing. Starting and stopping are done by the service worker; which view shows is decided by
// panel-view.js, so the rules are tested in Node.
import { CONSENT_VERSION } from './consent-version.js';
import { SITE_URL } from './site-url.js';
import { addFlags, countLine, hide, panelView, retract, setVideo, undo } from './panel-view.js';

const { confidenceLabel, clock, resetDate, timeLabel } = globalThis.BluffLabels;
const $ = (id) => document.getElementById(id);
const VIEWS = ['consent', 'ready', 'listening', 'stopped', 'refusal', 'needs-click'];
const tabId = Number(new URLSearchParams(location.search).get('tab'));
const SVG = 'http://www.w3.org/2000/svg';

let flags = [];
let current = null; // the last state from the service worker
let elapsed = 0; // seconds listened in this session
let ticker = null;

for (const link of document.querySelectorAll('.privacy-link')) link.href = `${SITE_URL}/privacy`;
$('consent-version').textContent = CONSENT_VERSION;

function ask(message) {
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

// One flag, as in 09-side-panel.html state d. Text is inserted as text, never as HTML.
function flagItem(flag, newest) {
  if (flag.hidden) {
    const li = element('li', 'flag-hidden', 'Hidden. ');
    const undoButton = element('button', 'text-button', 'Undo');
    undoButton.type = 'button';
    undoButton.setAttribute('aria-label', `Undo hiding possible ${flag.fallacy}`);
    undoButton.addEventListener('click', () => { flags = undo(flags, flag.id); drawFlags(); });
    li.append(undoButton);
    return li;
  }
  const c = confidenceLabel(flag.confidence);
  const where = timeLabel(flag);
  const li = element('li', `flag${c.lower ? ' flag--lower' : ''}${newest ? ' flag--new' : ''}`);
  li.setAttribute('aria-label', `Possible ${flag.fallacy}${c.lower ? ', less sure' : ''}`);
  const header = element('div', 'flag__header');
  const heading = element('div');
  const title = element('h3', 'flag__title', 'Possible ');
  title.append(element('span', 'flag__name', flag.fallacy));
  heading.append(element('p', 'flag__time', where.text), title);
  const dismiss = element('button', 'flag__dismiss');
  dismiss.type = 'button';
  dismiss.setAttribute('aria-label', 'Hide this flag');
  dismiss.append(icon('M4 4l8 8M12 4l-8 8'));
  dismiss.addEventListener('click', () => { flags = hide(flags, flag.id); drawFlags(); });
  header.append(heading, dismiss);
  const footer = element('div', 'flag__footer');
  const confidence = element('p', 'flag__confidence');
  confidence.append(element('span', 'flag__marker'), c.text);
  footer.append(confidence);
  if (where.jump) {
    const jump = element('button', 'button button--outline button--small');
    jump.type = 'button';
    jump.setAttribute('aria-label', `Jump to ${clock(flag.video.start)} in the video`);
    jump.append(icon('M3 8h9M8 4l4 4-4 4'), `Jump to ${clock(flag.video.start)}`);
    jump.addEventListener('click', () => ask({ type: 'jump', id: flag.id }));
    footer.append(jump);
  }
  li.append(header, element('blockquote', 'flag__quote', `“${flag.quote}”`), element('p', 'flag__reason', flag.explanation), footer);
  return li;
}

function drawFlags() {
  const listening = current?.view === 'listening';
  const show = ['listening', 'stopped', 'refusal'].includes(current?.view);
  $('flags-section').hidden = !show;
  $('flags-count').textContent = countLine(flags, listening);
  $('flags-empty').hidden = flags.length > 0 || !listening;
  $('flags').replaceChildren(...flags.map((f, i) => flagItem(f, listening && i === 0)));
  $('listening-tab').hidden = flags.length > 0;
}

function tick() {
  $('elapsed').textContent = clock(elapsed);
}

async function render() {
  const [{ acceptedConsentVersion }, state] = await Promise.all([chrome.storage.local.get('acceptedConsentVersion'), ask({ type: 'state' })]);
  const capturedTabId = state?.capturedTabId ?? null;
  if (capturedTabId === tabId && Array.isArray(state.flags)) {
    flags = addFlags(flags, state.flags.slice().sort((a, b) => a.id - b.id));
    if (typeof state.elapsed === 'number') elapsed = state.elapsed;
  }
  const view = panelView({
    acceptedVersion: acceptedConsentVersion, capturedTabId, tabId, granted: Boolean(state?.granted), problem: state?.problem ?? null, hasFlags: flags.length > 0,
  });
  current = { ...state, view };
  for (const id of VIEWS) $(id).hidden = id !== view;
  $('start').disabled = view !== 'ready';
  for (const id of ['accept', 'stop', 'restart']) $(id).disabled = false;
  showTab(state?.tab);
  $('refusal-text').textContent = `Bluff stopped: ${state?.problem?.text ?? ''} Listening is available again on ${resetDate(Date.now())}.`;
  // Other refusals show as a line under the view, in the words the service worker gives.
  const other = state?.problem && view !== 'refusal' && view !== 'listening' ? state.problem.text : '';
  $('problem').hidden = !other;
  $('problem').textContent = other ? `Bluff stopped: ${other}` : '';
  $('stopped-after').textContent = elapsed ? `Stopped after ${clock(elapsed)}` : 'Stopped';
  clearInterval(ticker);
  if (view === 'listening') { tick(); ticker = setInterval(() => { elapsed += 1; tick(); }, 1000); }
  drawFlags();
}

async function start(acceptedNow) {
  for (const id of ['accept', 'start', 'restart']) $(id).disabled = true;
  const result = await ask({ type: 'start', acceptedNow });
  if (result?.started) { flags = []; elapsed = 0; }
  await render();
}

// "I understand" starts listening, and the offscreen document sends the consent for this version when the
// API asks for it (consent-flow.js). A plain start carries no consent.
$('accept').addEventListener('click', () => start(CONSENT_VERSION));
$('start').addEventListener('click', () => start(null));
$('restart').addEventListener('click', () => start(null));
$('stop').addEventListener('click', async () => { $('stop').disabled = true; await ask({ type: 'stop' }); await render(); });
chrome.storage.onChanged.addListener((changes) => { if ('acceptedConsentVersion' in changes) render(); });

chrome.runtime.onMessage.addListener((message) => {
  if (message?.target !== 'panel' || message.tabId !== tabId) return false;
  if (message.type === 'changed') render();
  if (message.type === 'flags' && Array.isArray(message.flags)) { flags = addFlags(flags, message.flags); drawFlags(); }
  if (message.type === 'flag-times') { flags = flags.map((f) => (f.id === message.id ? { ...f, sinceStart: message.sinceStart } : f)); drawFlags(); }
  if (message.type === 'flag-video') { flags = setVideo(flags, message.id, message.video); drawFlags(); }
  if (message.type === 'retract') { flags = retract(flags, message.id); drawFlags(); }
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
