// Offscreen document. Holds the tab's audio stream and plays it back to the user.
// Later tasks also downsample the audio here and hold the long-lived websocket to the proxy.

let capture = null;

// Task 3 connects the worklet to `source` here. Playback does not depend on it.
function connectAudio(context, source) {
  // Capturing a tab mutes it, so send the audio back to the speakers.
  source.connect(context.destination);
}

async function startCapture(tabId, streamId) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId,
      },
    },
  });

  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  connectAudio(context, source);

  capture = { tabId, stream, context };

  stream.getAudioTracks()[0].addEventListener('ended', () => {
    chrome.runtime.sendMessage({ target: 'background', type: 'capture-ended', tabId });
  });
}

async function stopCapture() {
  if (!capture) return;
  const { stream, context } = capture;
  capture = null;
  stream.getTracks().forEach((track) => track.stop());
  await context.close();
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.target !== 'offscreen') return false;

  if (message.type === 'status') {
    sendResponse({ tabId: capture ? capture.tabId : null });
    return false;
  }

  if (message.type === 'start') {
    startCapture(message.tabId, message.streamId)
      .then(() => sendResponse({ capturing: true }))
      .catch((error) => sendResponse({ capturing: false, error: String(error) }));
    return true;
  }

  if (message.type === 'stop') {
    stopCapture().then(() => sendResponse({ stopped: true }));
    return true;
  }

  return false;
});
