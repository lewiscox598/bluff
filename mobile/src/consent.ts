// The phone's consent notice (task P4-14): its own version, so the extension's or the web app's never stands in
// (proxy/consent-version.js has the original; mobile/test/consent.test.ts checks they match). "draft" until
// Lewis and the solicitor sign the wording off: the signed-off wording gets a new version.
export const PHONE_CONSENT_VERSION = 'phone-draft-2026-11-18';

// DRAFT WORDING for Lewis and the solicitor, from the web app's microphone notice (site/app/listen/listen-app.jsx).
export const NOTICE = {
  draft: true,
  title: 'Before Bluff listens',
  paragraphs: [
    'While Bluff is listening, the sound your phone’s microphone picks up is sent to ElevenLabs to be transcribed, and the transcript to Anthropic to look for possible weak steps in the argument. Both are US companies.',
    'The microphone picks up everyone nearby, not only the sound you want Bluff to hear. Use it for sound playing near you, such as a TV or radio, and only where the people near you know Bluff is listening. Do not use it on a live call or meeting.',
    'On Bluff’s current plan, ElevenLabs keeps the audio and transcripts. Bluff itself does not store them.',
    'Bluff’s notes are made by AI and can be wrong. Bluff doesn’t check facts or detect lies.',
  ],
  button: 'I understand',
} as const;

// What to do with the API's ready message, as extension/consent-flow.js decides it. acceptedNow: the version
// the person has just accepted with "I understand" to start this session, or null for a plain start.
export function onReady(consent: { version?: string; recorded?: boolean } | undefined, acceptedNow: string | null): 'stream' | 'send-consent' | 'consent-needed' {
  if (consent?.recorded === true) return 'stream';
  if (acceptedNow === PHONE_CONSENT_VERSION && consent?.version === PHONE_CONSENT_VERSION) return 'send-consent';
  return 'consent-needed';
}
