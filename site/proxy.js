// Runs before every request, with no matcher, so pages, the 404 page and static files all get the headers
// in lib/security-headers.js. Each request gets a new nonce. Next.js reads it from the request's
// Content-Security-Policy header and puts it on its own scripts, which is why the pages render per request.
import { NextResponse } from 'next/server';
import { PERMISSIONS, PRACTISE_PERMISSIONS, STATIC_HEADERS, contentSecurityPolicy, newNonce } from './lib/security-headers.js';
import { apiUrl, practiseOn } from './lib/practise.js';

// Practise mode (task P4-21): only /practise, only while it is on, may use the microphone and reach the API.
export function proxy(request) {
  const api = practiseOn() && request.nextUrl.pathname === '/practise' ? apiUrl() : null;
  const policy = contentSecurityPolicy(newNonce(), { dev: process.env.NODE_ENV === 'development', connect: api ? [api] : [] });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  for (const [name, value] of STATIC_HEADERS) response.headers.set(name, value);
  response.headers.set('Permissions-Policy', api ? PRACTISE_PERMISSIONS : PERMISSIONS);
  return response;
}
