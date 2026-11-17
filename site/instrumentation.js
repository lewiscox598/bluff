// Runs once when the Next.js server starts (https://nextjs.org/docs/app/guides/instrumentation). In
// production the site refuses to start without a usable BLUFF_SITE_URL, because every absolute URL it sends
// the browser is built on it (lib/server.js checkSiteUrl), never on the request's own host.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') return;
  const { checkSiteUrl } = await import('./lib/server.js');
  try {
    checkSiteUrl();
  } catch (error) {
    console.error(`site: ${error.message} Not starting.`);
    process.exit(1);
  }
}
