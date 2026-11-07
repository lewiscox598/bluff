// Service worker. Starts and stops tab capture on the action click and shows the state on the badge.
//
// Chrome can shut this worker down when idle, so it keeps no state of its own. The offscreen
// document exists only while capturing, and it knows which tab is being captured.

function sendToOffscreen(type, data = {}) {
  return chrome.runtime.sendMessage({ target: 'offscreen', type, ...data });
}

function showBadge(tabId, isOn) {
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
  }
  if (capturedTabId !== tab.id) {
    await startCapture(tab.id);
  }
});

// The stream ended, which includes the captured tab being closed.
chrome.runtime.onMessage.addListener((message) => {
  if (message.target !== 'background' || message.type !== 'capture-ended') return;
  closeCapture()
    .then(() => showBadge(message.tabId, false))
    .catch(() => {}); // The tab may already be gone, along with its badge.
});

// A badge set for one tab is cleared when that tab navigates, but capture carries on.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && (await getCapturedTabId()) === tabId) {
    await showBadge(tabId, true);
  }
});
