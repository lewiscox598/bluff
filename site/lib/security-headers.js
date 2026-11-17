// The headers on every response from the site (plan task 9; security item 5). proxy.js sets them.
//
// Scripts: Next.js puts inline scripts in each page (the React payload), so the policy allows scripts only by
// a fresh per-request nonce, which Next.js reads from the Content-Security-Policy request header and adds to
// its own script tags. 'strict-dynamic' lets those scripts load the page's chunks. There is no
// 'unsafe-inline' for scripts, and 'unsafe-eval' only under `next dev`, where React needs it.
// Styles: only stylesheets from the site itself, or a nonce. The pages use no inline style attributes.
// Nothing is loaded from another origin: no analytics, no third-party scripts, no web fonts.

// connect: more addresses for connect-src, on one page only (practise mode's API websocket, task P4-21).
export function contentSecurityPolicy(nonce, { dev = false, connect = [] } = {}) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${connect.map((c) => ` ${c}`).join('')}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(dev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}

// The Permissions-Policy on every page; practise mode's page alone may use the microphone, from this site.
// display-capture is denied by name: its default allows the site's own pages to ask to share a tab or screen.
export const PERMISSIONS = 'camera=(), microphone=(), geolocation=(), display-capture=()';
export const PRACTISE_PERMISSIONS = 'camera=(), microphone=(self), geolocation=(), display-capture=()';
// The web app's listening page (task P4-09): sharing a tab, and the microphone fallback, from this site only.
export const LISTEN_PERMISSIONS = 'camera=(), microphone=(self), geolocation=(), display-capture=(self)';

// Name and value pairs, apart from the policy and Permissions-Policy.
export const STATIC_HEADERS = [
  ['Strict-Transport-Security', 'max-age=63072000; includeSubDomains'],
  ['X-Content-Type-Options', 'nosniff'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
];

// 16 random bytes, base64: unguessable and new for every request.
export function newNonce() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}
