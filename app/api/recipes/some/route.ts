import { RecipeBook } from '@/lib/server/recipes';
import { readJson, route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

const MOST = 50;

/** The recipes with these ids, for a device that doesn't have them yet. */
export const POST = route(async (request, _, user) => {
  const body = (await readJson(request)) as { ids?: unknown } | null;
  const ids = (Array.isArray(body?.ids) ? body.ids : []).filter((id) => typeof id === 'string').slice(0, MOST);
  return Response.json(await new RecipeBook(storeFor(user)).some(ids));
});
