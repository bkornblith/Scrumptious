import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, isSignedIn } from './lib/server/auth';

export function proxy(request: NextRequest) {
  if (isSignedIn(request.cookies.get(COOKIE)?.value)) return NextResponse.next();
  const { pathname } = request.nextUrl;
  if (pathname.startsWith('/api/')) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const login = new URL('/login', request.url);
  if (pathname !== '/') login.searchParams.set('next', pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|login|api/login|favicon.ico|icon.svg|apple-icon.png|icon-192.png|icon-512.png|icon-maskable.png|manifest.webmanifest).*)'],
};
