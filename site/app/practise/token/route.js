// POST /practise/token: the kept API token for the signed-in user's practice page (task P4-21; lib/server.js
// practiseTokenRoute). This site's origin and the session's CSRF token only (header X-CSRF-Token).
import { practiseTokenRoute } from '../../../lib/server.js';

export function POST(request) {
  return practiseTokenRoute(request);
}
