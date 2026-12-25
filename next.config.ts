import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['sharp', 'undici', 'onnxruntime-web'],
  // Read from disk while the app runs, so they have to be sent along.
  outputFileTracingIncludes: {
    '/api/pictures/[[]key[]]': ['lib/server/u2netp/u2netp.onnx', 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm}'],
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
