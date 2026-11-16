// GET /auth/callback: where the Bluff tenant sends the browser back with a code (task P3-09b). See
// lib/server.js completeSignIn and lib/auth.js finish for the checks.
import { completeSignIn } from '../../../lib/server.js';
import { AUTH_COOKIE } from '../../../lib/session.js';
import { redirect } from '../redirect.js';

export async function GET(request) {
  const query = Object.fromEntries(request.nextUrl.searchParams);
  const { location, setCookies } = await completeSignIn(query, request.cookies.get(AUTH_COOKIE)?.value);
  return redirect(location, setCookies, request.url);
}
