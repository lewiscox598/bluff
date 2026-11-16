// Values the pages show that come from Lewis's decisions, in one place. LAUNCH marks the ones that are still
// placeholders until launch (plan task 13: Lewis sets the price; the Web Store listing exists after task 12).
// Search the site for "LAUNCH" to find every use. Elements that show a placeholder also carry
// data-draft="pricing", as in the mockups.

// LAUNCH: the price is set at launch.
export const PRICE_PLACEHOLDER = '£XX per month, placeholder';

// The monthly usage cap, approved on 2026-11-14 (DECISIONS.md) and enforced by proxy/limits.js (capSeconds).
export const CAP = '20 hours a month';

// LAUNCH: the Chrome Web Store listing's address, once Bluff is published (task 12).
export const CHROME_WEB_STORE_URL = '#';

// How usage is counted (silence design note, option A, 2026-11-17). Wording for Lewis to approve; not shown
// on any page yet. It goes on the account page and in the extension's panel once he has.
export const USAGE_NOTE = 'Time with no sound isn’t counted towards your 20 hours.';
