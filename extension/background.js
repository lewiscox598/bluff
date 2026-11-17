// Service worker (task P3-12a). Clicking the Bluff icon opens Bluff's side panel for that tab only, and
// that click is what lets Chrome capture the tab (activeTab). The panel asks this worker to start and stop;
// the offscreen document captures and streams; the page script (page-b.js) shows the B and replays flags.
//
// Chrome can shut this worker down when idle, so what must survive lives in chrome.storage.session: which
// tabs Bluff may capture, the last refusal per tab, and which tabs have the panel open. The offscreen
// document exists only while capturing, and it knows which tab is being captured.
import { CALL_SITE_REASON, isCallSite } from './call-sites.js';
import { credentialFrom, needsRenewal } from './credentials.js';
import { signIn } from './sign-in.js';

// What to sign in to the API with: the test pass if a development copy has one, else the user's token,
// renewed silently first if it is near expiry (task P3-14). Null if there is neither.
async function currentCredential() {
  const local = await chrome.storage.local.get('testPass');
  let session = await chrome.storage.session.get(['accessToken', 'expiresAt']);
  if (!local.testPass && session.accessToken && needsRenewal(session.expiresAt)) {
    await signIn(false).catch(() => {}); // a failed silent renewal leaves the old token while it lasts
    session = await chrome.storage.session.get(['accessToken', 'expiresAt']);
  }
  return credentialFrom(local, session);
}

// A fresh token for the offscreen document's live connection, without any window: { token, expiresAt } or
// null. Never logged.
async function renewedToken() {
  // After Sign out (task P3-16) there is no token to renew, and renewing would sign the user back in.
  const { accessToken } = await chrome.storage.session.get('accessToken');
  if (!accessToken) return null;
  try {
    await signIn(false);
  } catch {
    return null;
  }
  const session = await chrome.storage.session.get(['accessToken', 'expiresAt']);
  const credential = credentialFrom({}, session);
  return credential?.token ? credential : null;
}

function sendToOffscreen(type, data = {}) {
  return chrome.runtime.sendMessage({ target: 'offscreen', type, ...data });
}

function sendToContent(tabId, type, data = {}) {
  return chrome.tabs.sendMessage(tabId, { target: 'content', type, ...data });
}

// The panel may be closed, in which case nobody receives this.
function toPanel(type, data = {}) {
  return chrome.runtime.sendMessage({ target: 'panel', type, ...data }).catch(() => {});
}

async function sessionGet(key) {
  return (await chrome.storage.session.get(key))[key] ?? {};
}

async function sessionUpdate(key, tabId, value) {
  const all = await sessionGet(key);
  if (value === undefined) delete all[tabId]; else all[tabId] = value;
  await chrome.storage.session.set({ [key]: all });
}

// The badge: the number of flags not yet seen while listening, else ON; OFF after a refusal. Its colours are
// the light annotation and card colours (design/mockups/10-nudge.html: 5.62:1).
function showBadge(tabId, text) {
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#9a5508' }).catch(() => {});
  chrome.action.setBadgeTextColor?.({ tabId, color: '#fffdf9' })?.catch?.(() => {});
  return chrome.action.setBadgeText({ tabId, text }).catch(() => {});
}

async function getCapturedTabId() {
  const documents = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (documents.length === 0) return null;
  try {
    const { tabId } = await sendToOffscreen('status');
    return tabId;
  } catch {
    return null; // The document closed between those two steps.
  }
}

// The page script's styles: the design tokens, then the B's own. Read here and passed in, so nothing is
// exposed to web pages as a web-accessible resource.
async function pageStyles() {
  const files = await Promise.all(['tokens.css', 'page-b.css'].map((file) => fetch(file).then((r) => r.text())));
  return files.join('\n');
}

// Adds the B to the captured tab, using the activeTab grant from the icon click. Capture carries on
// without it if the page cannot be scripted.
async function injectPageB(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['labels.js', 'replay.js', 'page-b.js'] });
    const panelOpen = Boolean((await sessionGet('panels'))[tabId]);
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (css, open) => { globalThis.bluffPageB?.setStyles(css); globalThis.bluffPageB?.setPanelOpen(open); },
      args: [await pageStyles(), panelOpen],
    });
    return true;
  } catch (error) {
    console.warn('Bluff: could not add the B to this tab.', error.message);
    return false;
  }
}

async function showFlags(tabId, flags) {
  try {
    await sendToContent(tabId, 'flags', { flags });
  } catch {
    // The page navigated and lost the page script. Try once to add it again.
    if (await injectPageB(tabId)) await sendToContent(tabId, 'flags', { flags }).catch(() => {});
  }
}

// Why the API closed the connection (plan tasks 5 and 6). The codes come from proxy/api.js; 1009 is the
// websocket code for a message that was too large. 4408's wording is the panel's, with the reset date.
const REFUSALS = {
  4401: 'your sign-in has expired. Sign in again in the panel.',
  4403: 'the API did not accept the sign-in. Sign in again in the panel (or, with a test pass, check it in Bluff\'s options).',
  4429: 'too many failed sign-ins. Wait 10 minutes and try again.',
  4402: 'this account has no active subscription.',
  4503: 'the API is not set up for this kind of sign-in.',
  4500: 'the API could not check the subscription. Try again shortly.',
  4400: 'the API received a message it did not expect.',
  4408: 'the monthly listening limit has been reached.',
  4409: 'Bluff is already listening in another tab. Stop it there first.',
  4410: 'the session time limit was reached. Start again to carry on.',
  4529: 'Bluff is busy. Try again shortly.',
  4412: 'the consent notice has not been accepted. Open Bluff and read it first.',
  1009: 'the API received a message that was too large.',
};

// 4403 with the reason 'account deleted': the account was deleted on the website (task P3-10c).
const ACCOUNT_DELETED = 'this account has been deleted. Its sign-in is removed within a month.';

async function showProblem(tabId, code, text) {
  await sessionUpdate('problems', tabId, { code, text });
  showBadge(tabId, 'OFF');
  chrome.action.setTitle({ tabId, title: `Bluff: ${text}` }).catch(() => {});
  toPanel('changed', { tabId });
}

// acceptedNow: the consent version the user accepted with "I understand" to start this session, or null.
async function startCapture(tabId, acceptedNow) {
  // Live calls and meetings (task L-01): never, whatever asked to start. The panel says so before Start too.
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (isCallSite(tab?.url)) {
    await showProblem(tabId, null, `this is a live call or meeting site. ${CALL_SITE_REASON}`);
    return { started: false };
  }
  await sessionUpdate('problems', tabId, undefined);
  chrome.action.setTitle({ tabId, title: chrome.runtime.getManifest().action.default_title }).catch(() => {});
  // The offscreen document cannot read chrome.storage, so the credential (test pass or token) is handed over
  // in the start message, and fresh tokens later through 'renew-token'. It is never logged.
  const { useLocalApi } = await chrome.storage.local.get('useLocalApi');
  const credential = await currentCredential();
  if (!credential) {
    await showProblem(tabId, null, 'you are not signed in. Sign in to Bluff in the panel, then press Start.');
    return { started: false };
  }
  let streamId;
  try {
    streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  } catch (error) {
    // Chrome no longer lets Bluff capture this tab: the page has loaded anew since the icon was clicked.
    console.warn('Bluff: Chrome did not allow capturing this tab.', error.message);
    await sessionUpdate('granted', tabId, undefined);
    toPanel('changed', { tabId });
    return { started: false };
  }
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['USER_MEDIA'],
    justification: 'Capture the audio of the current tab and play it back to the user.',
  });

  // useLocalApi is set only by a development copy's options page (dev/local-api.js).
  const result = await sendToOffscreen('start', { tabId, streamId, credential, useLocalApi: useLocalApi === true, acceptedNow });
  if (!result.capturing) {
    console.error('Bluff: capture did not start.', result.error);
    await chrome.offscreen.closeDocument();
    return { started: false };
  }
  await showBadge(tabId, 'ON');
  await injectPageB(tabId);
  toPanel('changed', { tabId });
  return { started: true };
}

// Closing the document ends everything inside it. The stop message releases the tracks and the
// AudioContext explicitly first.
async function closeCapture() {
  await sendToOffscreen('stop');
  await chrome.offscreen.closeDocument();
}

async function stopListening() {
  const capturedTabId = await getCapturedTabId();
  if (capturedTabId === null) return;
  await closeCapture();
  await showBadge(capturedTabId, '');
  // The B stays on the page, quiet, so the panel's Jump still works after Stop. It goes when the panel
  // closes (onConnect, below).
  await sendToContent(capturedTabId, 'stopped').catch(() => {});
  toPanel('changed', { tabId: capturedTabId });
}

// What the panel needs to draw its tab: the tab being listened to, whether Chrome lets Bluff capture this
// tab, the last refusal, the tab's title and address, and the session's flags while listening to it.
async function panelState(tabId) {
  const capturedTabId = await getCapturedTabId();
  const granted = Boolean((await sessionGet('granted'))[tabId]);
  const problem = (await sessionGet('problems'))[tabId] ?? null;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  let flags = null;
  let elapsed = null;
  if (capturedTabId === tabId) {
    const session = await sendToOffscreen('flags').catch(() => null);
    flags = session?.flags ?? [];
    elapsed = session?.elapsed ?? null;
    const videos = await sendToContent(tabId, 'videos').catch(() => null);
    if (videos) flags = flags.map((f) => (videos[f.id] ? { ...f, video: videos[f.id] } : f));
  }
  return { capturedTabId, granted, problem, flags, elapsed, tab: { title: tab?.title ?? '', url: tab?.url ?? '' } };
}

// From the panel. Starting on one tab stops listening on any other first: one session per account.
async function fromPanel(message) {
  if (message.type === 'state') return panelState(message.tabId);
  if (message.type === 'stop') return stopListening();
  if (message.type === 'jump') return sendToContent(message.tabId, 'jump', { id: message.id }).catch(() => {});
  if (message.type === 'start') {
    if ((await getCapturedTabId()) === message.tabId) return undefined;
    await stopListening();
    return startCapture(message.tabId, message.acceptedNow ?? null);
  }
  return undefined;
}

// The icon opens the side panel for this tab only. No await comes before open(): Chrome allows it only in
// response to a user action, and the click must still count when it runs
// (https://developer.chrome.com/docs/extensions/reference/api/sidePanel).
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.setOptions({ tabId: tab.id, path: `panel.html?tab=${tab.id}`, enabled: true });
  chrome.sidePanel.open({ tabId: tab.id }).catch((error) => console.warn('Bluff: the side panel did not open.', error.message));
  sessionUpdate('granted', tab.id, true).then(() => toPanel('changed', { tabId: tab.id }));
});

// The panel keeps a port open while it is showing, so the page knows when flags are being seen there.
chrome.runtime.onConnect.addListener((port) => {
  const match = /^panel:(\d+)$/.exec(port.name);
  if (!match) return;
  const tabId = Number(match[1]);
  sessionUpdate('panels', tabId, true);
  sendToContent(tabId, 'panel', { open: true }).catch(() => {});
  port.onDisconnect.addListener(async () => {
    sessionUpdate('panels', tabId, undefined);
    // Once listening has stopped, the panel closing ends the session's flags, so the B goes too.
    const captured = await getCapturedTabId();
    sendToContent(tabId, captured === tabId ? 'panel' : 'clear', { open: false }).catch(() => {});
  });
});

// Spot it first's keyboard shortcut (task P4-20d; manifest "commands"): passed to that tab's side panel, which
// marks the moment only if spot it first is on and it is listening. Nothing else is done with it.
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'mark-moment') return;
  const tabId = tab?.id ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (typeof tabId === 'number') chrome.runtime.sendMessage({ target: 'panel', type: 'spot-mark', tabId }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== 'background') return false;

  // A plain explanation of one flag (task P3-12b), for the B or the panel. While listening, the listening
  // connection asks for it (offscreen.js); afterwards the panel, which holds the flags, does.
  if (message.type === 'explain') {
    const tabId = sender.tab?.id ?? message.tabId;
    getCapturedTabId()
      .then((captured) => (captured === tabId
        ? sendToOffscreen('explain', { id: message.id })
        : chrome.runtime.sendMessage({ target: 'panel', type: 'explain-request', tabId, id: message.id })))
      .then((answer) => sendResponse({ text: answer?.text ?? null, fair: answer?.fair ?? null, question: answer?.question ?? null }), () => sendResponse({ text: null }));
    return true;
  }

  // The offscreen document's token is about to expire (task P3-14). Only extension pages may ask, never a
  // script in a web page (sender.tab), so the token never reaches a page.
  if (message.type === 'renew-token') {
    if (sender.tab || sender.id !== chrome.runtime.id) return false;
    renewedToken().then((credential) => sendResponse({ credential }), () => sendResponse({ credential: null }));
    return true;
  }

  if (['state', 'start', 'stop', 'jump'].includes(message.type)) {
    fromPanel(message).then((result) => sendResponse(result ?? {}), (error) => {
      console.error('Bluff: the panel request failed.', error);
      sendResponse({});
    });
    return true;
  }

  // The API recorded consent for this version (or had it already): the panel stops showing the notice.
  if (message.type === 'consent-recorded') {
    chrome.storage.local.set({ acceptedConsentVersion: message.version });
  }

  // The API has no consent for the current version and the user did not just accept it: stop, and let the
  // panel show the notice again.
  if (message.type === 'consent-needed') {
    chrome.storage.local.remove('acceptedConsentVersion')
      .then(() => closeCapture())
      .then(() => showProblem(message.tabId, 4412, REFUSALS[4412]))
      .then(() => sendToContent(message.tabId, 'clear'))
      .catch(() => {});
  }

  if (message.type === 'flags') {
    showFlags(message.tabId, message.flags);
    toPanel('flags', { tabId: message.tabId, flags: message.flags });
  }
  // The argument map's outline (task P4-22d): only the panel holds it.
  if (message.type === 'outline') toPanel('outline', { tabId: message.tabId, claims: message.claims });

  // A flag's audio times arrived after the flag (proxy/flag-times.js), already turned into wall times.
  if (message.type === 'flag-times') {
    const { tabId, id, startWall, endWall, sinceStart } = message;
    sendToContent(tabId, 'flag-times', { id, startWall, endWall }).catch(() => {});
    toPanel('flag-times', { tabId, id, sinceStart });
  }

  if (message.type === 'retract') {
    sendToContent(message.tabId, 'retract', { id: message.id }).catch(() => {});
    toPanel('retract', { tabId: message.tabId, id: message.id });
  }

  // From the page: where a flag is in the video, or that it cannot be replayed there.
  if (message.type === 'flag-video' && sender.tab) {
    toPanel('flag-video', { tabId: sender.tab.id, id: message.id, video: message.video });
  }

  // From the page: how many flags have not been seen yet.
  if (message.type === 'unseen' && sender.tab) {
    getCapturedTabId().then((captured) => {
      if (captured === sender.tab.id) showBadge(sender.tab.id, message.count > 0 ? String(message.count) : 'ON');
    });
  }

  // Render timings from the page go back to the proxy through the offscreen document.
  if (message.type === 'rendered') {
    sendToOffscreen('rendered', { id: message.id, receivedAt: message.receivedAt, renderedAt: message.renderedAt }).catch(() => {});
  }

  // The API closed the connection while capturing: listening stops, and the panel says why.
  if (message.type === 'proxy-lost') {
    const why = message.deleted ? ACCOUNT_DELETED : REFUSALS[message.code] ?? 'lost the connection to the API.';
    closeCapture()
      .then(() => sendToContent(message.tabId, 'stopped').catch(() => {}))
      .then(() => showProblem(message.tabId, message.code ?? null, why))
      .catch(() => {});
  }

  // The stream ended, which includes the captured tab being closed.
  if (message.type === 'capture-ended') {
    closeCapture()
      .then(() => showBadge(message.tabId, ''))
      .then(() => sendToContent(message.tabId, 'stopped'))
      .then(() => toPanel('changed', { tabId: message.tabId }))
      .catch(() => {}); // The tab may already be gone, along with its badge.
  }
  return false;
});

// A page that loads anew ends the activeTab grant (https://developer.chrome.com/docs/extensions/develop/
// concepts/activeTab). Chrome does not say which loads count (a site that changes page without loading,
// such as a video site, keeps it), so the grant is taken away only when Start is refused (startCapture),
// and the panel then asks for another click on the icon. A badge set for one tab is cleared when that tab
// navigates, but capture carries on, so it is set again.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && (await getCapturedTabId()) === tabId) await showBadge(tabId, 'ON');
});

chrome.tabs.onRemoved.addListener((tabId) => {
  for (const key of ['granted', 'problems', 'panels']) sessionUpdate(key, tabId, undefined);
});
