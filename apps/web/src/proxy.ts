import { NextResponse, type NextRequest } from 'next/server';

const open = ['/login', '/register', '/forgot', '/reset', '/invite'];
/** CSP à nonce, et redirection rapide sans session. L'API reste seule juge des droits. */
export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (process.env.SITE_ONLY && path !== '/') return NextResponse.redirect(new URL('/', req.url));
  if (path !== '/' && !req.cookies.has('unira_session') && !open.some((p) => path.startsWith(p))) {
    const to = new URL('/login', req.url);
    to.searchParams.set('next', path + req.nextUrl.search);
    return NextResponse.redirect(to);
  }
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== 'production';
  const csp = [
    "default-src 'self'", `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
    // Les images distantes ne servent qu'aux e-mails, dans un cadre isolé, à la demande.
    "img-src 'self' data: https:", "font-src 'self'", `connect-src 'self' ${process.env.WS_ORIGIN || (dev || ['localhost', '127.0.0.1'].includes(req.nextUrl.hostname) ? 'ws://localhost:4000 ws://localhost:3000' : 'wss:')}`,
    "frame-src 'self'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
  ].join('; ');
  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('content-security-policy', csp);
  return res;
}
export const config = { matcher: ['/((?!api/|_next/static|_next/image|brand/|.*\\.(?:svg|png|ico|webmanifest)$).*)'] };
