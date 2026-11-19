// GET /auth/log-in: to the Bluff tenant's sign-in page (task P3-09b). The tenant's own page
// collects the email address and password; the site never sees either.
import { beginSignIn } from '../../../lib/server.js';
import { redirect } from '../redirect.js';

export async function GET(request) {
  try {
    // ?next= is only a key; server.js keeps it only if it is on the fixed list (task P4-17).
    const { location, setCookies } = await beginSignIn(false, {}, request.nextUrl.searchParams.get('next'));
    return redirect(location, setCookies);
  } catch (error) {
    console.log(`sign-in: could not start: ${error.constructor?.name ?? 'Error'}`);
    return redirect('/log-in?problem=unavailable', []);
  }
}
