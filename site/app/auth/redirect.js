// A 303 redirect with Set-Cookie headers, for the auth route handlers. The Location is always absolute on the
// site's own public address, BLUFF_SITE_URL, never the request's host: behind App Service the request URL
// carries the internal address (http://0.0.0.0:8080), which the browser cannot reach. An absolute location
// (the tenant's sign-in page) is used as it is.
import { siteOrigin } from '../../lib/server.js';

export function siteUrl(location) {
  return /^https?:\/\//.test(location) ? location : new URL(location, `${siteOrigin()}/`).toString();
}

export function redirect(location, setCookies = []) {
  const headers = new Headers({ Location: siteUrl(location), 'Cache-Control': 'no-store' });
  for (const c of setCookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 303, headers });
}
