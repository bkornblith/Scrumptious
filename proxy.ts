import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE, userFor } from './lib/server/auth';

/** Sends anyone who isn't signed in to the sign-in page. The API checks for itself, in route(). */
export async function proxy(request: NextRequest) {
  if (await userFor(request.cookies.get(COOKIE)?.value)) return NextResponse.next();
  const { pathname } = request.nextUrl;
  const login = new URL('/login', request.url);
  if (pathname !== '/') login.searchParams.set('next', pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|login|api/|favicon.ico|icon.svg|apple-icon.png|icon-192.png|icon-512.png|icon-maskable.png|manifest.webmanifest).*)'],
};
