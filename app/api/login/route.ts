import { signIn } from '@/lib/server/auth';
import { messageFor, startSession } from '@/lib/server/route';

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { name?: unknown; password?: unknown } | null;
  try {
    const user = typeof body?.name === 'string' && typeof body.password === 'string' ? await signIn(body.name, body.password) : null;
    if (!user) {
      await new Promise((r) => setTimeout(r, 700)); // Slows down guessing.
      return Response.json({ error: 'That username and password don’t match.' }, { status: 401 });
    }
    await startSession(request, user);
    return Response.json({ id: user.id });
  } catch (error) {
    return Response.json({ error: messageFor(error) }, { status: 500 });
  }
}
