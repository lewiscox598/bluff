// One listening connection to the API (task P4-14), as extension/offscreen.js runs one: the token first; audio
// only after the API answers {type:'ready'} with the phone notice recorded; each 100 ms frame as bytes, then
// {type:'frame', n, at}; flags and retractions turned into cards. The socket is passed in (React Native's
// WebSocket in the app, a stand-in in the tests), so this runs in Node. No transcript, token or quote is logged.
import { authMessage } from './credentials.ts';
import { PHONE_CONSENT_VERSION, onReady } from './consent.ts';
import { type Card, withFlags, withoutCard } from './cards.ts';
import { frameBytes } from './pcm.ts';

// The part of the WebSocket API this uses.
export type Socket = {
  readyState: number;
  binaryType?: string;
  send(data: string | ArrayBuffer): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: (() => void) | null;
};
const OPEN = 1;

export type Status =
  | { kind: 'connecting' }
  | { kind: 'listening' }
  | { kind: 'consent-needed' }
  | { kind: 'ended'; code: number; message: string };

// What the person reads when the API closes the connection (codes from proxy/api.js REFUSALS).
export function endMessage(code: number, reason = ''): string {
  if (code === 1000) return 'Stopped.';
  if (code === 4401 && reason === 'token expired') return 'Your sign-in ran out. Sign in again to keep listening.';
  if (code === 4401) return 'Bluff could not sign you in. Sign in again.';
  if (code === 4402) return 'This Bluff account has no active plan for listening.';
  if (code === 4403 && reason === 'account deleted') return 'This Bluff account has been deleted.';
  if (code === 4403) return 'Bluff could not check your sign-in. Sign in again.';
  if (code === 4408) return 'You have reached this month’s listening limit.';
  if (code === 4409) return 'Bluff is already listening for this account somewhere else.';
  if (code === 4410) return 'Bluff stopped: that is the longest one session can run. Start again to carry on.';
  if (code === 4412) return 'Please read and accept the notice first.';
  if (code === 4429) return 'Too many attempts. Please wait a few minutes, then try again.';
  return 'The connection to Bluff stopped. Please try again.';
}

type Options = {
  open: () => Socket;
  accessToken: string;
  acceptedNow: string | null; // PHONE_CONSENT_VERSION if the person just tapped "I understand"
  onCards: (update: (cards: Card[]) => Card[]) => void;
  onStatus: (status: Status) => void;
  now?: () => number;
};

export function connect({ open, accessToken, acceptedNow, onCards, onStatus, now = Date.now }: Options) {
  const socket = open();
  socket.binaryType = 'arraybuffer';
  let ready = false;
  let accepted = acceptedNow;
  let frames = 0;
  let startedAt = 0;
  let ended = false;
  onStatus({ kind: 'connecting' });

  socket.onopen = () => socket.send(JSON.stringify(authMessage(accessToken)));
  socket.onerror = () => {};
  socket.onclose = ({ code, reason }) => {
    ready = false;
    if (ended) return;
    ended = true;
    onStatus({ kind: 'ended', code, message: endMessage(code, reason) });
  };
  socket.onmessage = ({ data }) => {
    if (typeof data !== 'string') return;
    let message: { type?: string; consent?: { version?: string; recorded?: boolean }; flags?: unknown[]; id?: unknown };
    try { message = JSON.parse(data); } catch { return; }
    if (message.type === 'ready') {
      const next = onReady(message.consent, accepted);
      if (next === 'send-consent') {
        accepted = null; // sent once; the API answers ready again with recorded: true
        socket.send(JSON.stringify({ type: 'consent', version: PHONE_CONSENT_VERSION }));
      } else if (next === 'stream') {
        ready = true;
        startedAt = now();
        onStatus({ kind: 'listening' });
      } else {
        ended = true;
        onStatus({ kind: 'consent-needed' });
        socket.close(1000);
      }
    }
    if (message.type === 'flags' && Array.isArray(message.flags)) {
      const since = (now() - startedAt) / 1000;
      const flags = message.flags;
      onCards((cards) => withFlags(cards, flags, since));
    }
    if (message.type === 'retract' && typeof message.id === 'number') {
      const id = message.id;
      onCards((cards) => withoutCard(cards, id));
    }
  };

  return {
    // A finished 16 kHz frame from the Downsampler. Nothing is sent before the API is ready.
    sendFrame(frame: Int16Array) {
      if (!ready || socket.readyState !== OPEN) return false;
      socket.send(frameBytes(frame));
      socket.send(JSON.stringify({ type: 'frame', n: frames, at: now() }));
      frames += 1;
      return true;
    },
    // A fresh access token for the same person, before the old one runs out.
    renew(token: string) {
      if (socket.readyState === OPEN) socket.send(JSON.stringify(authMessage(token)));
    },
    stop() {
      ready = false;
      if (!ended) { ended = true; onStatus({ kind: 'ended', code: 1000, message: endMessage(1000) }); }
      if (socket.readyState === OPEN) socket.close(1000);
    },
  };
}
