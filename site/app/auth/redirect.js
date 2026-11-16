// A 303 redirect with Set-Cookie headers, for the auth route handlers.
export function redirect(location, setCookies = [], base) {
  const headers = new Headers({ Location: new URL(location, base).toString(), 'Cache-Control': 'no-store' });
  for (const c of setCookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 303, headers });
}
