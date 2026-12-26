import type { NextConfig } from 'next';

/** Different for every build, so that an open app can tell when a newer one is live. */
process.env.APP_VERSION ??= Date.now().toString(36);

const config: NextConfig = {
  env: { APP_VERSION: process.env.APP_VERSION },
  poweredByHeader: false,
  serverExternalPackages: ['sharp', 'undici'],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex' },
        ],
      },
    ];
  },
};

export default config;
