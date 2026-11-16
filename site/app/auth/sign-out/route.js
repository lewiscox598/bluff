// POST /auth/sign-out: ends the site's session (task P3-09b). It needs this site's origin and the
// session's CSRF token. It signs out of the site only, not of Microsoft.
import { sessionKey, siteOrigin } from '../../../lib/server.js';
import { SESSION_COOKIE, cookie, postAllowed } from '../../../lib/session.js';
import { redirect } from '../redirect.js';

export async function POST(request) {
  const cookieValue = request.cookies.get(SESSION_COOKIE)?.value;
  const form = await request.formData().catch(() => null);
  const allowed = postAllowed({
    origin: request.headers.get('origin'), siteOrigin: siteOrigin(), cookieValue, token: form?.get('csrf'), keyBase64: sessionKey(),
  });
  if (!allowed) return new Response('Forbidden', { status: 403 });
  return redirect('/', [cookie(SESSION_COOKIE, '', 0)], request.url);
}
