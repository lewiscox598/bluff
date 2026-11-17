// Starts the built site (run `npm run build` first; `npm test` does) on a free local port, in this process,
// with Next.js's own request handler, so proxy.js runs exactly as under `next start`. Offline: nothing here
// or in the site makes a request beyond 127.0.0.1.
import http from 'node:http';
import { fileURLToPath } from 'node:url';

export const SITE_DIR = fileURLToPath(new URL('..', import.meta.url));

export async function startSite() {
  process.env.NEXT_TELEMETRY_DISABLED = '1';
  // The site will not start without its public address (instrumentation.js); tests that need a real one set
  // it before this, and to the real port after.
  process.env.BLUFF_SITE_URL ??= 'http://127.0.0.1:1';
  const { default: next } = await import('next');
  const app = next({ dev: false, dir: SITE_DIR, quiet: true });
  await app.prepare();
  const handle = app.getRequestHandler();
  const server = http.createServer((request, response) => handle(request, response));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await app.close?.();
    },
  };
}
