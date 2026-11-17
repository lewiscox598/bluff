// Offscreen document. Holds the tab's audio stream, plays it back to the user, and streams it
// to the Bluff API. The first message on the socket is the sign-in: the user's access token, or a development
// copy's test pass (credentials.js, task P3-14); audio follows only after the API answers {type:'ready'} with
// consent recorded (plan task 11, consent-flow.js). The credential is held in memory here and never logged. Playback is connected first and nothing in the streaming path feeds back
// into it, so a closed proxy or a failed worklet leaves the tab audible.
import { CONSENT_VERSION } from './consent-version.js';
import { onReady } from './consent-flow.js';
import { createAudioClock } from './audio-clock.js';
import { apiUrl } from './api-url.js';
import { reviewPayload } from './panel-view.js';
import { RETRY_MS, authMessage, renewDelay } from './credentials.js';

let capture = null;

function connectPlayback(context, source) {
  // Capturing a tab mutes it, so send the audio back to the speakers.
  source.connect(context.destination);
}

// A signed-in connection's token is renewed silently before it expires (task P3-14): the service worker
// gets a fresh one without a window, and it is sent on the same socket. A failed renewal is tried again
// every RETRY_MS while the old token lasts; after that the API closes with 4401 and the panel says so.
function scheduleRenewal(current, socket, expiresAt) {
  clearTimeout(current.renewTimer);
  current.renewTimer = setTimeout(async () => {
    if (capture !== current || socket.readyState !== WebSocket.OPEN) return;
    const answer = await chrome.runtime.sendMessage({ target: 'background', type: 'renew-token' }).catch(() => null);
    if (capture !== current || socket.readyState !== WebSocket.OPEN) return;
    const fresh = answer?.credential;
    if (fresh?.token && fresh.expiresAt > Date.now()) {
      socket.send(JSON.stringify(authMessage(fresh)));
      scheduleRenewal(current, socket, fresh.expiresAt);
    } else if (expiresAt > Date.now()) {
      console.warn('Bluff: the sign-in could not be renewed; trying again shortly.');
      current.renewTimer = setTimeout(() => scheduleRenewal(current, socket, expiresAt), RETRY_MS);
    }
  }, renewDelay(expiresAt));
}

async function startStreaming(current, credential, useLocalApi) {
  const url = await apiUrl(useLocalApi);
  if (capture !== current) return;
  const socket = new WebSocket(url);
  current.socket = socket;
  current.ready = false;
  socket.addEventListener('open', () => {
    socket.send(JSON.stringify(authMessage(credential)));
    if (!credential.testPass && credential.token) scheduleRenewal(current, socket, credential.expiresAt);
  });
  socket.addEventListener('error', () => console.error('Bluff: proxy connection failed.'));
  // A drop while still capturing is shown on the badge, so it can be seen without the console.
  // The tab stays audible; only the analysis has stopped.
  socket.addEventListener('close', ({ code, reason }) => {
    clearTimeout(current.renewTimer);
    if (capture !== current) return;
    console.error(`Bluff: ${new Date().toISOString()} proxy connection closed (code ${code}${reason ? `, ${reason}` : ''}). Not retrying; analysis has stopped.`);
    // The reason goes too only when it is 'account deleted' (P3-10c), which shares 4403 with other refusals.
    chrome.runtime.sendMessage({ target: 'background', type: 'proxy-lost', tabId: current.tabId, code, deleted: code === 4403 && reason === 'account deleted' });
  });
  // A flag's start and end in the audio become wall times here, where the frames' send times are known
  // (audio-clock.js); the page turns those into the video's own time. sinceStart is for "since you started".
  const timesOf = (start, end) => ({
    startWall: current.clock.wallAt(start), endWall: current.clock.wallAt(end), sinceStart: start,
  });
  // Text messages from the proxy carry flags. Pass them to the service worker for the captured tab.
  socket.addEventListener('message', ({ data }) => {
    if (typeof data !== 'string' || capture !== current) return;
    let message;
    try { message = JSON.parse(data); } catch { return console.error('Bluff: the proxy sent a message that is not JSON.'); }
    if (message.type === 'ready') {
      const next = onReady(message.consent, current.acceptedNow);
      if (next === 'send-consent') {
        current.acceptedNow = null; // sent once; the API answers ready again with recorded: true
        socket.send(JSON.stringify({ type: 'consent', version: CONSENT_VERSION }));
      } else if (next === 'stream') {
        current.ready = true;
        chrome.runtime.sendMessage({ target: 'background', type: 'consent-recorded', version: message.consent.version });
      } else {
        chrome.runtime.sendMessage({ target: 'background', type: 'consent-needed', tabId: current.tabId });
      }
    }
    if (message.type === 'flags' && Array.isArray(message.flags)) {
      const flags = message.flags.map((f) => (typeof f.start === 'number' && typeof f.end === 'number'
        ? { ...f, ...timesOf(f.start, f.end) }
        : { ...f, sinceStart: current.clock.sinceStart(Date.now()) }));
      current.flags.push(...flags);
      chrome.runtime.sendMessage({ target: 'background', type: 'flags', tabId: current.tabId, flags });
    }
    // An outline of what was argued (task P4-22d, only with the argument map on): to the panel, which keeps it.
    if (message.type === 'outline' && Array.isArray(message.claims)) {
      chrome.runtime.sendMessage({ target: 'background', type: 'outline', tabId: current.tabId, claims: message.claims });
    }
    // Times for a flag found before its words were committed (proxy/flag-times.js).
    if (message.type === 'flag-times' && typeof message.start === 'number' && typeof message.end === 'number') {
      const times = timesOf(message.start, message.end);
      const flag = current.flags.find((f) => f.id === message.id);
      if (flag) Object.assign(flag, times);
      chrome.runtime.sendMessage({ target: 'background', type: 'flag-times', tabId: current.tabId, id: message.id, ...times });
    }
    // An explanation the page's B asked for (task P3-12b), or why there is none.
    if ((message.type === 'explanations' || message.type === 'review-error') && current.explaining.has(message.requestId)) {
      const settle = current.explaining.get(message.requestId);
      current.explaining.delete(message.requestId);
      settle(message.type === 'explanations' ? explanationOf(message.items?.[0]) : null);
    }
    // A flag the analyser withdrew because the transcript changed.
    if (message.type === 'retract' && typeof message.id === 'number') {
      current.flags = current.flags.filter((f) => f.id !== message.id);
      chrome.runtime.sendMessage({ target: 'background', type: 'retract', tabId: current.tabId, id: message.id });
    }
  });

  await current.context.audioWorklet.addModule('pcm-worklet.js');
  if (capture !== current) return;

  // No outputs: this node can only listen to the stream.
  // After each frame, a text message says when it was sent, for the proxy's latency log.
  const worklet = new AudioWorkletNode(current.context, 'pcm-worklet', { numberOfOutputs: 0 });
  let frames = 0;
  worklet.port.onmessage = ({ data }) => {
    // Nothing is sent before the API has accepted the pass and checked the subscription.
    if (socket.readyState !== WebSocket.OPEN || !current.ready) return;
    socket.send(data);
    const at = Date.now();
    current.clock.sent(frames, at);
    socket.send(JSON.stringify({ type: 'frame', n: frames, at }));
    frames += 1;
  };
  current.source.connect(worklet);
}

async function startCapture(tabId, streamId, credential, useLocalApi, acceptedNow) {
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

  // flags: this session's flags, for a side panel opened while listening. In memory only.
  // explained: flag id -> a promise for its plain explanation, so each flag is explained once.
  capture = {
    tabId, stream, context, source, socket: null, acceptedNow, clock: createAudioClock(), flags: [],
    explained: new Map(), explaining: new Map(), nextRequest: 1, renewTimer: null,
  };

  stream.getAudioTracks()[0].addEventListener('ended', () => {
    chrome.runtime.sendMessage({ target: 'background', type: 'capture-ended', tabId });
  });

  startStreaming(capture, credential, useLocalApi).catch((error) => console.error('Bluff: streaming did not start.', error));
}

// One explanation as the extension passes it on: the text, and (task P4-18) the fair version and a question to
// ask when the API sent them. Null without a text.
function explanationOf(item) {
  if (typeof item?.text !== 'string' || !item.text) return null;
  return { text: item.text, fair: typeof item.fair === 'string' ? item.fair : null, question: typeof item.question === 'string' ? item.question : null };
}

function explainFlag(id) {
  const current = capture;
  const flag = current?.flags.find((f) => f.id === id);
  if (!flag || current.socket?.readyState !== WebSocket.OPEN || !current.ready) return Promise.resolve(null);
  if (!current.explained.has(id)) {
    const requestId = current.nextRequest;
    current.nextRequest += 1;
    const answer = new Promise((resolve) => { current.explaining.set(requestId, resolve); });
    current.socket.send(JSON.stringify({ type: 'explain', requestId, flags: reviewPayload([flag]), overall: false }));
    // A failed explanation is not kept, so a later Jump can try again.
    current.explained.set(id, answer.then((found) => { if (found === null) current.explained.delete(id); return found; }));
  }
  return current.explained.get(id);
}

async function stopCapture() {
  if (!capture) return;
  const { stream, context, socket, renewTimer } = capture;
  clearTimeout(renewTimer);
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

  if (message.type === 'flags') {
    sendResponse({ flags: capture ? capture.flags : [], elapsed: capture ? capture.clock.sinceStart(Date.now()) : 0 });
    return false;
  }

  // A plain explanation of one flag, over the listening connection (task P3-12b). Null if there is none.
  if (message.type === 'explain') {
    explainFlag(message.id).then((found) => sendResponse(found ?? { text: null }), () => sendResponse({ text: null }));
    return true;
  }

  if (message.type === 'start') {
    startCapture(message.tabId, message.streamId, message.credential, message.useLocalApi === true, message.acceptedNow ?? null)
      .then(() => sendResponse({ capturing: true }))
      .catch((error) => sendResponse({ capturing: false, error: String(error) }));
    return true;
  }

  // When the page received and rendered a flag, passed on by the service worker for the latency log.
  if (message.type === 'rendered') {
    if (capture?.socket?.readyState === WebSocket.OPEN) {
      capture.socket.send(JSON.stringify({ type: 'rendered', id: message.id, receivedAt: message.receivedAt, renderedAt: message.renderedAt }));
    }
    return false;
  }

  if (message.type === 'stop') {
    stopCapture().then(() => sendResponse({ stopped: true }));
    return true;
  }

  return false;
});
