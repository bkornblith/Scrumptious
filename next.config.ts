import type { NextConfig } from 'next';
import { COOKIE } from './lib/cookie';
import { ANY_RECIPE } from './lib/pages';

/** Different for every build, so that an open app can tell when a newer one is live. */
process.env.APP_VERSION ??= Date.now().toString(36);

const cookie = { type: 'cookie' as const, key: COOKIE };
const RECIPE = '/recipes/:id([a-z0-9-]{8,40})';
/** What anyone may open: the sign-in page, the API, which checks for itself, and the app's own files. */
const OPEN = '_next/static|_next/image|login|api/|favicon.ico|icon.svg|apple-icon.png|icon-192.png|icon-512.png|icon-maskable.png|manifest.webmanifest';

const config: NextConfig = {
  env: { APP_VERSION: process.env.APP_VERSION },
  poweredByHeader: false,
  serverExternalPackages: ['sharp', 'undici'],
  // Vercel keeps the functions of every version. These are the picture library for other kinds of computers.
  outputFileTracingExcludes: { '/**': ['node_modules/@img/*linuxmusl*/**', 'node_modules/@img/*wasm32*/**'] },
  // Vercel follows these rules without running any of the app's code. Pages hold nothing private, so having a cookie is enough here.
  async redirects() {
    // In development there may be no password, and then nobody has a cookie.
    if (process.env.NODE_ENV !== 'production') return [];
    return [
      { source: '/', missing: [cookie], destination: '/login', permanent: false },
      { source: `/:path((?!${OPEN}).+)`, missing: [cookie], destination: '/login?next=/:path', permanent: false },
    ];
  },
  async rewrites() {
    return {
      // This one goes before the sign-in page itself is looked for. Without a value, Next would add the cookie to the address.
      beforeFiles: [{ source: '/login', has: [{ ...cookie, value: '.+' }], destination: '/login/again' }],
      afterFiles: [
        { source: RECIPE, destination: ANY_RECIPE[0] },
        { source: `${RECIPE}/edit`, destination: ANY_RECIPE[1] },
      ],
      fallback: [],
    };
  },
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
