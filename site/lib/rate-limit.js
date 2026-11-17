// The site's rate limits (security item 5, task P3-12s gap C): in memory, which is right for one App Service
// instance (plan: a shared store only if there are more). Each request to a limited route counts against its
// client address and, once known, its signed-in user; over the limit it gets 429 with Retry-After.
//
// Limits per 10 minutes (proposal, for review):
//   sign-in callback   20 per address        (no user yet; a real sign-in needs one)
//   checkout, portal   30 per address, 10 per user, each
//   delete              20 per address,  5 per user
//   practise callback   20 per address        (task P4-21; as the sign-in callback)
//   practise token      60 per address, 30 per user (one per practice start)
//
// The address: behind App Service (BLUFF_TRUST_PROXY=1, set by deploy-site.sh) the front end appends the
// address it saw to X-Forwarded-For, so only the rightmost entry is trusted, with its port dropped, as in the
// API (proxy/api.js clientAddress). Without that setting every request shares one "local" address.
// Nothing here is logged: no address and no user ID.

export const WINDOW_MS = 10 * 60 * 1000;
export const LIMITS = {
  callback: { ip: 20 },
  checkout: { ip: 30, user: 10 },
  portal: { ip: 30, user: 10 },
  delete: { ip: 20, user: 5 },
  'practise-callback': { ip: 20 },
  'practise-token': { ip: 60, user: 30 },
};
const MAX_KEYS = 10_000; // a flood of new addresses cannot grow memory without bound

export function createLimiter({ now = Date.now } = {}) {
  const hits = new Map(); // key -> times within the window, oldest first
  const recent = (key) => (hits.get(key) ?? []).filter((at) => now() - at < WINDOW_MS);
  return {
    // Counts one request for key; true if it is over max (and then it is not counted again).
    over(key, max) {
      const kept = recent(key);
      if (kept.length >= max) { hits.set(key, kept); return true; }
      hits.delete(key); // re-inserted last, so the Map stays in order of last use
      hits.set(key, [...kept, now()]);
      if (hits.size > MAX_KEYS) hits.delete(hits.keys().next().value);
      return false;
    },
    // Seconds until the oldest counted request leaves the window.
    retryAfter(key) {
      const kept = recent(key);
      return kept.length ? Math.max(1, Math.ceil((kept[0] + WINDOW_MS - now()) / 1000)) : 1;
    },
    size: () => hits.size,
  };
}

export function clientAddress(headers, trustProxy = process.env.BLUFF_TRUST_PROXY === '1') {
  if (!trustProxy) return 'local';
  const last = String(headers.get('x-forwarded-for') ?? '').split(',').map((e) => e.trim()).filter(Boolean).at(-1);
  if (!last) return 'local';
  const bracketed = last.match(/^\[([^\]]+)\](?::\d+)?$/);
  if (bracketed) return bracketed[1];
  return /^[^:]+:\d+$/.test(last) ? last.split(':')[0] : last;
}

// The 429 response, or null when the request may go on. uid: the signed-in user, or null before it is known.
export function limited(limiter, route, headers, uid = null) {
  const rule = LIMITS[route];
  const keys = [[`${route}:ip:${clientAddress(headers)}`, rule.ip]];
  if (uid && rule.user) keys.push([`${route}:user:${uid}`, rule.user]);
  for (const [key, max] of keys) {
    if (limiter.over(key, max)) {
      return new Response(JSON.stringify({ error: 'too many requests' }), {
        status: 429, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': String(limiter.retryAfter(key)) },
      });
    }
  }
  return null;
}
