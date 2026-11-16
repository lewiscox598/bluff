// Next.js settings for the site. Security headers are set in proxy.js, not here.
/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false, // no X-Powered-By: Next.js
  reactStrictMode: true,
  images: { unoptimized: true }, // no image optimiser: the pages have no images
  turbopack: { root: import.meta.dirname },
  // Task P3-15: the build also writes .next/standalone, the run-time files with only the node_modules they
  // use, which infra/deploy-site.sh packages (App Service runs `node server.js` there; nothing is installed).
  output: 'standalone',
  // The build ID for /healthz, fixed at build time: deploy-site.sh sets BLUFF_BUILD to the git short hash.
  env: { BLUFF_BUILD: process.env.BLUFF_BUILD || 'dev' },
};
