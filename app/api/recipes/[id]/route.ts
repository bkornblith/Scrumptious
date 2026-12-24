import { cleanRecipe, RecipeBook } from '@/lib/server/recipes';
import { readJson, route } from '@/lib/server/route';

type Params = { id: string };

export const GET = route<Params>(async (_, { id }) => Response.json(await new RecipeBook().get(id)));

/** Also brings back a deleted recipe under its old id, which is how undo works. */
export const PUT = route<Params>(async (request, { id }) =>
  Response.json(await new RecipeBook().save(cleanRecipe(await readJson(request)), id)),
);

export const DELETE = route<Params>(async (_, { id }) => {
  await new RecipeBook().remove(id);
  return new Response(null, { status: 204 });
});
