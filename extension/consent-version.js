// The version of the consent notice in the extension's popup (plan task 11; security item 7). Change it
// whenever the notice's wording changes, so everyone accepts the new wording before listening again.
// proxy/consent-version.js is the original. extension/consent-version.js is an exact copy, because the
// extension cannot load files from outside its folder; proxy/consent-version.test.js checks the two match.
// "draft" while the wording waits for Lewis's sign-off: the signed-off wording gets a new version.
export const CONSENT_VERSION = 'draft-2026-11-16';

// Practise mode's own notice (task P4-21): the person's microphone, on the website. A separate version, so
// accepting one notice never stands in for the other. "draft" until Lewis and the solicitor sign it off.
export const PRACTISE_CONSENT_VERSION = 'practise-draft-2026-11-17';
