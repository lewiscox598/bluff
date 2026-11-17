// Every route the API serves, and where each one's user comes from (security item 2, route test; task P3-12s
// gap D). proxy/routes.test.js fails if api.js or billing.js handles a path or websocket message type that is
// not listed here, or if any route reads a user ID from its input: the user always comes from the
// connection's own sign-in, never from what the client sends.
export const HTTP_ROUTES = [
  { method: 'GET', path: '/healthz', user: 'none', reads: [] },
  { method: 'POST', path: '/billing/checkout', user: 'test user, by the test pass (development only)', reads: ['Authorization header'] },
  { method: 'POST', path: '/billing/portal', user: 'test user, by the test pass (development only)', reads: ['Authorization header'] },
  { method: 'GET', path: '/billing/done', user: 'none', reads: [] },
  { method: 'POST', path: '/stripe/webhook', user: "Stripe's signed event (client_reference_id set by Bluff at checkout)", reads: ['raw body', 'Stripe-Signature header'] },
];
// Websocket messages, on the one upgrade path. The first must be auth; the rest act for that connection's user.
export const WS_MESSAGES = [
  { type: 'auth', user: 'the verified token (entra:<oid>) or the test pass', reads: ['token', 'pass', 'mode', 'source'] },
  { type: 'consent', user: 'the connection', reads: ['version'] },
  { type: 'frame', user: 'the connection', reads: ['n', 'at'] },
  { type: 'rendered', user: 'the connection', reads: ['id', 'receivedAt', 'renderedAt'] },
  { type: 'explain', user: 'the connection', reads: ['requestId', 'flags', 'overall'] },
  { type: 'ask', user: 'the connection', reads: ['requestId', 'question', 'flags', 'history'] },
  // The argument map (task P4-22d): a review connection only, and only with BLUFF_MAP on.
  { type: 'map', user: 'the connection', reads: ['requestId', 'outline'] },
];
