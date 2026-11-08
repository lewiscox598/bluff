// Offscreen document. Holds the tab's audio stream, plays it back to the user, and streams it
// to the local proxy. Playback is connected first and nothing in the streaming path feeds back
// into it, so a closed proxy or a failed worklet leaves the tab audible.

const PROXY_URL = 'ws://127.0.0.1:8787';

let capture = null;

function connectPlayback(context, source) {
  // Capturing a tab mutes it, so send the audio back to the speakers.
  source.connect(context.destination);
}

async function startStreaming(current) {
  const socket = new WebSocket(PROXY_URL);
  current.socket = socket;
  socket.addEventListener('error', () => console.error('Bluff: proxy connection failed.'));
  socket.addEventListener('close', () => {
    if (capture === current) console.error('Bluff: proxy connection closed. Not retrying.');
  });
  // Text messages from the proxy carry flags. Pass them to the service worker for the captured tab.
  socket.addEventListener('message', ({ data }) => {
    if (typeof data !== 'string' || capture !== current) return;
    let message;
    try { message = JSON.parse(data); } catch { return console.error('Bluff: the proxy sent a message that is not JSON.'); }
    if (message.type === 'flags' && Array.isArray(message.flags)) {
      chrome.runtime.sendMessage({ target: 'background', type: 'flags', tabId: current.tabId, flags: message.flags });
    }
  });

  await current.context.audioWorklet.addModule('pcm-worklet.js');
  if (capture !== current) return;

  // No outputs: this node can only listen to the stream.
  const worklet = new AudioWorkletNode(current.context, 'pcm-worklet', { numberOfOutputs: 0 });
  worklet.port.onmessage = ({ data }) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(data);
  };
  current.source.connect(worklet);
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
  connectPlayback(context, source);

  capture = { tabId, stream, context, source, socket: null };

  stream.getAudioTracks()[0].addEventListener('ended', () => {
    chrome.runtime.sendMessage({ target: 'background', type: 'capture-ended', tabId });
  });

  startStreaming(capture).catch((error) => console.error('Bluff: streaming did not start.', error));
}

async function stopCapture() {
  if (!capture) return;
  const { stream, context, socket } = capture;
  capture = null;
  socket?.close();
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
