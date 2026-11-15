// Service worker. Starts and stops tab capture on the action click and shows the state on the badge.
//
// Chrome can shut this worker down when idle, so it keeps no state of its own. The offscreen
// document exists only while capturing, and it knows which tab is being captured.

function sendToOffscreen(type, data = {}) {
  return chrome.runtime.sendMessage({ target: 'offscreen', type, ...data });
}

function showBadge(tabId, isOn) {
  chrome.action.setTitle({ tabId, title: chrome.runtime.getManifest().action.default_title }).catch(() => {});
  return chrome.action.setBadgeText({ tabId, text: isOn ? 'ON' : '' });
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

// The overlay's styles: the design tokens, then the callout styles. They are read here and passed
// to the content script, so nothing has to be exposed to web pages as a web-accessible resource.
async function overlayStyles() {
  const files = await Promise.all(['tokens.css', 'overlay.css'].map((file) => fetch(file).then((r) => r.text())));
  return files.join('\n');
}

// Injects the content script into the captured tab, using the activeTab grant from the action
// click. Capture carries on without the overlay if the page cannot be scripted.
async function injectOverlay(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (css) => globalThis.bluffOverlay?.setStyles(css),
      args: [await overlayStyles()],
    });
    return true;
  } catch (error) {
    console.warn('Bluff: could not add the overlay to this tab.', error.message);
    return false;
  }
}

function sendToContent(tabId, type, data = {}) {
  return chrome.tabs.sendMessage(tabId, { target: 'content', type, ...data });
}

async function showFlags(tabId, flags) {
  try {
    await sendToContent(tabId, 'flags', { flags });
  } catch {
    // The page navigated and lost the content script. Try once to add it again.
    if (await injectOverlay(tabId)) await sendToContent(tabId, 'flags', { flags }).catch(() => {});
  }
}

// Why the API closed the connection, in words for the badge's tooltip (plan tasks 5 and 6). The codes come from
// proxy/api.js; 1009 is the websocket code for a message that was too large.
const REFUSALS = {
  4401: 'the API did not receive the test pass in time.',
  4403: 'the API did not accept the test pass. Check it in Bluff\'s options.',
  4429: 'too many wrong test passes. Wait 10 minutes and try again.',
  4402: 'the test user has no active subscription.',
  4503: 'the API has no test pass set up.',
  4500: 'the API could not check the subscription. Try again shortly.',
  4400: 'the API received a message it did not expect.',
  4408: 'the monthly listening limit has been reached. Listening is available again next month.',
  4409: 'Bluff is already listening in another tab. Stop it there first.',
  4410: 'the session time limit was reached. Start again to carry on.',
  4529: 'Bluff is busy. Try again shortly.',
  1009: 'the API received a message that was too large.',
};

function showProblem(tabId, text) {
  chrome.action.setBadgeText({ tabId, text: 'OFF' }).catch(() => {});
  chrome.action.setTitle({ tabId, title: `Bluff: ${text}` }).catch(() => {});
}

async function startCapture(tabId) {
  // The test pass lives in chrome.storage.local, which the offscreen document cannot read, so it is handed
  // over in the start message. It is never logged.
  const { testPass, useLocalApi } = await chrome.storage.local.get(['testPass', 'useLocalApi']);
  if (!testPass) {
    showProblem(tabId, 'no test pass is saved. Open Bluff\'s options (right-click the Bluff button, then Options) and paste it.');
    return;
  }
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['USER_MEDIA'],
    justification: 'Capture the audio of the current tab and play it back to the user.',
  });

  // useLocalApi is set only by a development copy's options page (dev/local-api.js).
  const result = await sendToOffscreen('start', { tabId, streamId, testPass, useLocalApi: useLocalApi === true });
  if (!result.capturing) {
    console.error('Bluff: capture did not start.', result.error);
    await chrome.offscreen.closeDocument();
    return;
  }
  await showBadge(tabId, true);
  await injectOverlay(tabId);
}

// Closing the document ends everything inside it. The stop message releases the tracks and the
// AudioContext explicitly first.
async function closeCapture() {
  await sendToOffscreen('stop');
  await chrome.offscreen.closeDocument();
}

chrome.action.onClicked.addListener(async (tab) => {
  const capturedTabId = await getCapturedTabId();
  if (capturedTabId !== null) {
    await closeCapture();
    await showBadge(capturedTabId, false);
    await sendToContent(capturedTabId, 'clear').catch(() => {});
  }
  if (capturedTabId !== tab.id) {
    await startCapture(tab.id);
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.target !== 'background') return;

  if (message.type === 'flags') {
    showFlags(message.tabId, message.flags);
  }

  // The API connection closed while capturing: capture carries on, but nothing is analysed. A refusal
  // says why; anything else is a lost connection.
  if (message.type === 'proxy-lost') {
    const why = REFUSALS[message.code] ?? 'lost the connection to the API.';
    showProblem(message.tabId, `${why} Click to stop.`);
  }

  if (message.type === 'retract') {
    sendToContent(message.tabId, 'retract', { id: message.id }).catch(() => {});
  }

  // Render timings from the content script go back to the proxy through the offscreen document.
  if (message.type === 'rendered') {
    sendToOffscreen('rendered', { id: message.id, receivedAt: message.receivedAt, renderedAt: message.renderedAt }).catch(() => {});
  }

  // The stream ended, which includes the captured tab being closed.
  if (message.type === 'capture-ended') {
    closeCapture()
      .then(() => showBadge(message.tabId, false))
      .then(() => sendToContent(message.tabId, 'clear'))
      .catch(() => {}); // The tab may already be gone, along with its badge.
  }
});

// A badge set for one tab is cleared when that tab navigates, but capture carries on.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && (await getCapturedTabId()) === tabId) {
    await showBadge(tabId, true);
  }
});
