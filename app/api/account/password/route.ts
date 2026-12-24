import { UserError } from '@/lib/server/errors';
import { readJson, route, startSession } from '@/lib/server/route';
import { checkPassword, setPassword } from '@/lib/server/users';

export const PUT = route(async (request, _, user) => {
  if (user.admin) throw new UserError('Your password is the APP_PASSWORD setting in Vercel. Change it there.');
  const body = (await readJson(request)) as { current?: unknown; next?: unknown } | null;
  if (typeof body?.current !== 'string' || !(await checkPassword(user.name, body.current))) {
    await new Promise((r) => setTimeout(r, 700)); // Slows down guessing.
    throw new UserError('That’s not your current password.');
  }
  await setPassword(user.id, body.next);
  await startSession(request, user); // Every other device is signed out.
  return new Response(null, { status: 204 });
});
