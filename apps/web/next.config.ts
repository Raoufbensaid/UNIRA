import type { NextConfig } from 'next';

// Sur Vercel sans API déclarée, seule la page d'accueil est servie : pas de formulaire qui ne peut pas fonctionner.
const siteOnly = !!process.env.VERCEL && !process.env.API_INTERNAL_URL;
const api = process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000';
export default {
  output: process.env.VERCEL ? undefined : 'standalone',
  env: { SITE_ONLY: siteOnly ? '1' : '' },
  poweredByHeader: false,
  transpilePackages: ['@unira/brand', '@unira/client', '@unira/permissions', '@unira/ui', '@unira/validation'],
  experimental: { optimizePackageImports: ['lucide-react', 'radix-ui', 'simple-icons'] },
  // Même origine que l'API : les cookies restent HttpOnly et SameSite.
  rewrites: async () => (siteOnly ? [] : [{ source: '/api/:path*', destination: `${api}/api/:path*` }]),
  headers: async () => [{ source: '/:path*', headers: [
    { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'X-Frame-Options', value: 'DENY' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
  ] }],
} satisfies NextConfig;
