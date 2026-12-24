import { cleanRecipe, RecipeBook } from '@/lib/server/recipes';
import { readJson, route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

type Params = { id: string };

export const GET = route<Params>(async (_, { id }, user) => Response.json(await new RecipeBook(storeFor(user)).get(id)));

export const PUT = route<Params>(async (request, { id }, user) =>
  Response.json(await new RecipeBook(storeFor(user)).save(cleanRecipe(await readJson(request)), id)),
);

export const DELETE = route<Params>(async (_, { id }, user) => {
  await new RecipeBook(storeFor(user)).remove(id);
  return new Response(null, { status: 204 });
});
