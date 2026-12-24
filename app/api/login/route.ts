import { cookies } from 'next/headers';
import { COOKIE, passwordMatches, sessionToken } from '@/lib/server/auth';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  if (typeof body?.password !== 'string' || !passwordMatches(body.password)) {
    await new Promise((r) => setTimeout(r, 700)); // Slows down guessing.
    return Response.json({ error: 'That’s not the password.' }, { status: 401 });
  }
  (await cookies()).set(COOKIE, sessionToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: new URL(request.url).protocol === 'https:',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
  return Response.json({ ok: true });
}
