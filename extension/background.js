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

async function startCapture(tabId) {
  const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['USER_MEDIA'],
    justification: 'Capture the audio of the current tab and play it back to the user.',
  });

  const result = await sendToOffscreen('start', { tabId, streamId });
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

  // The proxy connection dropped while capturing: capture carries on, but nothing is analysed.
  if (message.type === 'proxy-lost') {
    chrome.action.setBadgeText({ tabId: message.tabId, text: 'OFF' }).catch(() => {});
    chrome.action.setTitle({ tabId: message.tabId, title: 'Bluff: lost the connection to the proxy. Click to stop.' }).catch(() => {});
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
