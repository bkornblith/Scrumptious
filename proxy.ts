import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, mayBeSignedIn } from './lib/server/auth';

/** Sends anyone who isn't signed in to the sign-in page. Pages hold nothing private, so a quick look will do: the API checks for itself, in route(). */
export function proxy(request: NextRequest) {
  if (mayBeSignedIn(request.cookies.get(COOKIE)?.value)) return NextResponse.next();
  const { pathname } = request.nextUrl;
  const login = new URL('/login', request.url);
  if (pathname !== '/') login.searchParams.set('next', pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|login|api/|favicon.ico|icon.svg|apple-icon.png|icon-192.png|icon-512.png|icon-maskable.png|manifest.webmanifest).*)'],
};
