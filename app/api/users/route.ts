import { adminRoute, readJson } from '@/lib/server/route';
import { addUser, listUsers } from '@/lib/server/users';

export const GET = adminRoute(async () => Response.json(await listUsers()));

export const POST = adminRoute(async (request) => {
  const body = (await readJson(request)) as { name?: unknown; password?: unknown } | null;
  return Response.json(await addUser(body?.name, body?.password), { status: 201 });
});
