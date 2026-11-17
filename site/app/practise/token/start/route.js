// GET /practise/token/start: off to the tenant for the API's scope (task P4-21; lib/server.js
// beginPractiseToken). 404 while practise mode is hidden.
import { beginPractiseToken } from '../../../../lib/server.js';
import { redirect } from '../../../auth/redirect.js';

export async function GET(request) {
  try {
    const result = await beginPractiseToken(request);
    if (result.notFound) return new Response('Not found', { status: 404 });
    return redirect(result.location, result.setCookies);
  } catch (error) {
    console.log(`practise: could not start: ${error.constructor?.name ?? 'Error'}`);
    return redirect('/practise?problem=token', []);
  }
}
