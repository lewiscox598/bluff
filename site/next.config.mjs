// Next.js settings for the site. Security headers are set in proxy.js, not here.
/** @type {import('next').NextConfig} */
export default {
  poweredByHeader: false, // no X-Powered-By: Next.js
  reactStrictMode: true,
  images: { unoptimized: true }, // no image optimiser: the pages have no images
  turbopack: { root: import.meta.dirname },
};
