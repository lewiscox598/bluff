// Every page and route handler on the site, and where each one's user comes from (security item 2, route
// test; task P3-12s gap D). proxy/routes.test.js fails if site/app gains a page or route that is not listed
// here, or if any of them reads a user ID from its input: the user always comes from the signed session.
export const SITE_ROUTES = [
  { path: '/', kind: 'page', user: 'none' },
  { path: '/pricing', kind: 'page', user: 'none' },
  { path: '/install', kind: 'page', user: 'none' },
  { path: '/how-it-works', kind: 'page', user: 'none' },
  { path: '/faq', kind: 'page', user: 'none' },
  { path: '/privacy', kind: 'page', user: 'none' },
  { path: '/terms', kind: 'page', user: 'none' },
  { path: '/sign-up', kind: 'page', user: 'none' },
  { path: '/log-in', kind: 'page', user: 'none' },
  { path: '/account', kind: 'page', user: 'session' },
  { path: '/account/deleted', kind: 'page', user: 'none' },
  // Task P4-17: account deletion with no site links, opened by the phone app; signed out, it signs in and comes back.
  { path: '/delete-account', kind: 'page', user: 'session' },
  { path: '/account/checkout', kind: 'route', user: 'session (CSRF and origin)' },
  { path: '/account/portal', kind: 'route', user: 'session (CSRF and origin)' },
  { path: '/account/delete', kind: 'route', user: 'session (CSRF and origin)' },
  { path: '/auth/sign-up', kind: 'route', user: 'none (starts sign-in)' },
  { path: '/auth/log-in', kind: 'route', user: 'none (starts sign-in)' },
  { path: '/auth/callback', kind: 'route', user: "the tenant's verified ID token (entra:<oid>)" },
  { path: '/auth/sign-out', kind: 'route', user: 'session (CSRF and origin)' },
  { path: '/healthz', kind: 'route', user: 'none' },
  // The web app (task P4-10): 404 unless BLUFF_WEBAPP is on.
  { path: '/listen', kind: 'page', user: 'session' },
  // Practise mode (task P4-21): all four answer 404 unless BLUFF_PRACTISE is on (the token routes also serve /listen).
  { path: '/practise', kind: 'page', user: 'session' },
  { path: '/practise/token/start', kind: 'route', user: 'session (starts the token flow)' },
  { path: '/practise/token/callback', kind: 'route', user: "the tenant's verified ID token, which must match the session" },
  { path: '/practise/token', kind: 'route', user: 'session (CSRF and origin), and the kept token\'s user must match' },
];
