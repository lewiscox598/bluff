// GET /practise/token/callback: where the tenant sends the browser back with the code for the API's scope
// (task P4-21; lib/server.js completePractiseToken). Rate-limited per address, as sign-in's callback is.
import { completePractiseToken, rateLimited } from '../../../../lib/server.js';
import { redirect } from '../../../auth/redirect.js';

export async function GET(request) {
  const tooMany = rateLimited('practise-callback', request);
  if (tooMany) return tooMany;
  const result = await completePractiseToken(request);
  if (result.notFound) return new Response('Not found', { status: 404 });
  return redirect(result.location, result.setCookies);
}
