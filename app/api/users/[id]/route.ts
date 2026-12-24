import { adminRoute, readJson } from '@/lib/server/route';
import { removeUser, setPassword } from '@/lib/server/users';

type Params = { id: string };

export const maxDuration = 60;

export const PUT = adminRoute<Params>(async (request, { id }) => {
  const body = (await readJson(request)) as { password?: unknown } | null;
  await setPassword(id, body?.password);
  return new Response(null, { status: 204 });
});

export const DELETE = adminRoute<Params>(async (_, { id }) => {
  await removeUser(id);
  return new Response(null, { status: 204 });
});
