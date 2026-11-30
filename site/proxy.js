// Runs before every request, with no matcher, so pages, the 404 page and static files all get the headers
// in lib/security-headers.js. Each request gets a new nonce. Next.js reads it from the request's
// Content-Security-Policy header and puts it on its own scripts, which is why the pages render per request.
import { NextResponse } from 'next/server';
import { LISTEN_PERMISSIONS, PERMISSIONS, PRACTISE_PERMISSIONS, STATIC_HEADERS, contentSecurityPolicy, newNonce } from './lib/security-headers.js';
import { apiUrl, practiseOn, webappOn } from './lib/practise.js';

// Practise mode (task P4-21): only /practise, only while it is on, may use the microphone and reach the API.
// The web app (task P4-09): only /listen, only while it is on, may share a tab, use the microphone and reach it.
// The site's address is https://callbluff.app (task P4-07). www.callbluff.app has its own certificate and
// sends every request there, path and query kept, with a permanent redirect.
export const APEX = 'https://callbluff.app';
const WWW_HOST = 'www.callbluff.app';

export function proxy(request) {
  const path = request.nextUrl.pathname;
  const host = (request.headers.get('host') ?? '').toLowerCase().replace(/:\d+$/, '');
  if (host === WWW_HOST) {
    const redirect = NextResponse.redirect(`${APEX}${path}${request.nextUrl.search}`, 301);
    for (const [name, value] of STATIC_HEADERS) redirect.headers.set(name, value);
    return redirect;
  }
  const page = practiseOn() && path === '/practise' ? 'practise' : webappOn() && path === '/listen' ? 'listen' : null;
  const api = page ? apiUrl() : null;
  const policy = contentSecurityPolicy(newNonce(), { dev: process.env.NODE_ENV === 'development', connect: api ? [api] : [] });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  for (const [name, value] of STATIC_HEADERS) response.headers.set(name, value);
  response.headers.set('Permissions-Policy', !api ? PERMISSIONS : page === 'listen' ? LISTEN_PERMISSIONS : PRACTISE_PERMISSIONS);
  return response;
}
