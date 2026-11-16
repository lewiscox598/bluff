// POST /account/delete: deletes the signed-in user's account (task P3-10c). The checks and steps are in
// lib/server.js (deleteAccountRoute) and lib/deletion.js.
import { deleteAccountRoute } from '../../../lib/server.js';

export function POST(request) {
  return deleteAccountRoute(request);
}
