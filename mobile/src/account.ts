// "Delete account" (task P4-17; Google Play's account deletion rule, read 19 November 2026): the app's path is
// a link that opens the website's delete-only page in the system browser. That page has no site links,
// pricing or Subscribe (docs/STORE_PAYMENT_RULES.md), and signed out it signs in and comes back to itself.
export const SITE_URL = 'https://bluff-site-3e5ed6.azurewebsites.net'; // as extension/site-url.js
export const DELETE_ACCOUNT = { label: 'Delete account', url: `${SITE_URL}/delete-account` } as const;
