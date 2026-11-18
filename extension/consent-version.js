// The version of the consent notice in the extension's popup (plan task 11; security item 7). Change it
// whenever the notice's wording changes, so everyone accepts the new wording before listening again.
// proxy/consent-version.js is the original. extension/consent-version.js is an exact copy, because the
// extension cannot load files from outside its folder; proxy/consent-version.test.js checks the two match.
// "draft" while the wording waits for Lewis's sign-off: the signed-off wording gets a new version.
export const CONSENT_VERSION = 'draft-2026-11-16';

// Practise mode's own notice (task P4-21): the person's microphone, on the website. A separate version, so
// accepting one notice never stands in for the other. "draft" until Lewis and the solicitor sign it off.
export const PRACTISE_CONSENT_VERSION = 'practise-draft-2026-11-17';

// The web app's microphone fallback (task P4-10; decision 4): sound playing near the person, through the
// microphone, which picks up everyone nearby. Its own notice and version. "draft" until the solicitor signs it off.
export const MIC_CONSENT_VERSION = 'mic-draft-2026-11-17';

// The phone app (task P4-14): the person's phone microphone, which picks up everyone nearby. Its own notice and
// version, so accepting the web app's or the extension's notice never stands in. "draft" until the solicitor
// signs it off.
export const PHONE_CONSENT_VERSION = 'phone-draft-2026-11-18';
