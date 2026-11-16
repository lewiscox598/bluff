// GET /auth/sign-up: to the Bluff tenant's sign-up page (prompt=create) (task P3-09b). The tenant's own page
// collects the email address and password; the site never sees either.
import { beginSignIn } from '../../../lib/server.js';
import { redirect } from '../redirect.js';

export async function GET(request) {
  try {
    const { location, setCookies } = await beginSignIn(true);
    return redirect(location, setCookies, request.url);
  } catch (error) {
    console.log(`sign-in: could not start: ${error.constructor?.name ?? 'Error'}`);
    return redirect('/log-in?problem=unavailable', [], request.url);
  }
}
