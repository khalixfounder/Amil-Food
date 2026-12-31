import type { NextConfig } from 'next';
import { OLD } from './lib/redirects';

const api = process.env.API_URL ?? 'http://127.0.0.1:4250';
const config: NextConfig = {
  transpilePackages: ['@amil/shared'],
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  experimental: { turbopackFileSystemCacheForDev: false, agentUpgrade: false },
  async rewrites() { return [{ source: '/api/:path*', destination: `${api}/api/:path*` }, { source: '/ws', destination: `${api}/ws` }]; },
  // Eski amylfood.uz manzillari yangi sahifalarga 301 bilan o'tadi (TZ 7.5)
  async redirects() { return OLD.map(([source, to]) => ({ source, destination: `/ru${to}`, statusCode: 301 as const })); },
  async headers() {
    return [
      { source: '/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }, { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' }, { key: 'Content-Security-Policy', value: "frame-ancestors 'self' https://web.telegram.org https://*.telegram.org; base-uri 'self'; object-src 'none'" }] },
      { source: '/(fonts|pack)/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' }] },
    ];
  },
};
export default config;
