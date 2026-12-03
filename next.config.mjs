// The storefront embeds no third-party iframe (Paymob's hosted payment page is
// a full-page redirect via window.location.href, not an iframe on our own
// pages — see components/CheckoutForm.tsx). Third-party scripts:
// Meta's Pixel (connect.facebook.net), loaded by lib/meta/pixel-client.ts
// only when NEXT_PUBLIC_META_PIXEL_ID is set; its beacons go to
// www.facebook.com. Microsoft Clarity (components/Clarity.tsx, only when
// NEXT_PUBLIC_CLARITY_PROJECT_ID is set) loads from www.clarity.ms and sends
// to <letter>.clarity.ms, hence the one *.clarity.ms wildcard.
// Everything else stays tight. script-src/style-src keep 'unsafe-inline' because
// Next.js's own hydration bootstrap and this app's inline `style={{}}` usage
// need it; there is no dangerouslySetInnerHTML anywhere in the codebase, so
// the main XSS backstop is React's default output escaping, not the CSP.
// React/Turbopack's dev-mode client uses eval() for debugging (never in a
// production build — see React's own console warning), so 'unsafe-eval' is
// scoped to development only rather than weakening the production policy.
const isDev = process.env.NODE_ENV !== 'production';
const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
const posthogAssetsHost = posthogHost?.replace('.i.posthog.com', '-assets.i.posthog.com');

const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}${posthogAssetsHost ? ` ${posthogAssetsHost}` : ''} https://connect.facebook.net https://www.clarity.ms https://*.clarity.ms`,
  // Google Fonts stylesheet, loaded via a <link> in app/layout.tsx.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  // Product images are admin-pasted links to arbitrary hosts (see images.remotePatterns below);
  // this also covers Leaflet's OpenStreetMap tile images for the Admin delivery-location map (older orders).
  "img-src 'self' data: https:",
  // Google Fonts serves the actual font files from a separate host.
  "font-src 'self' data: https://fonts.gstatic.com",
  `connect-src 'self'${posthogHost ? ` ${posthogHost}` : ''} https://www.facebook.com https://connect.facebook.net https://*.clarity.ms https://c.bing.com`,
  "worker-src 'self' blob:",
  // Meta's Pixel sends larger events (e.g. with its automatic page/product
  // details) as a POST from a hidden iframe to www.facebook.com/tr instead of
  // an image request; without these two, those events are silently dropped.
  // Only that one Meta host is allowed — no wildcard.
  "frame-src 'self' https://www.facebook.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://www.facebook.com",
  "frame-ancestors 'self'",
].join('; ');

/** @type {import('next').NextConfig} */
const nextConfig = {
  // No `output: 'standalone'` — Railway's Nixpacks builder runs `npm run
  // build` + `npm start` directly in a full node_modules environment, so
  // standalone (meant for minimal Docker images) isn't needed and actually
  // breaks plain `next start`.
  agentRules: false,
  // Don't advertise the framework in an X-Powered-By response header.
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
    ],
    // Product photos are served as resized WebP. Keep each resized copy for
    // 30 days instead of re-encoding the multi-MB originals every 4 hours.
    formats: ['image/webp'],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Phone-first widths (a 390px-wide phone at 2–3x needs ~828–1200px).
    deviceSizes: [640, 750, 828, 1080, 1200, 1600, 1920],
    // 75 everywhere; 90 only for the full-screen zoom view (ProductGallery).
    qualities: [75, 90],
  },
  async headers() {
    return [
      {
        // The push service worker must never be served stale from a cache, or
        // a bug fix to notification handling could take days to reach phones.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: CSP },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self)' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
        ],
      },
    ];
  },
};

export default nextConfig;
