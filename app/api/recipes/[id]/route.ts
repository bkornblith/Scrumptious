import { after } from 'next/server';
import { cleanRecipe } from '@/lib/recipe';
import { RecipeBook } from '@/lib/server/recipes';
import { readJson, route } from '@/lib/server/route';
import { drawPictures } from '@/lib/server/sketch';
import { storeFor } from '@/lib/server/users';

type Params = { id: string };

// Pictures are drawn after the answer is sent.
export const maxDuration = 60;

export const GET = route<Params>(async (_, { id }, user) => Response.json(await new RecipeBook(storeFor(user)).get(id)));

export const PUT = route<Params>(async (request, { id }, user) => {
  after(() => drawPictures(user));
  return Response.json(await new RecipeBook(storeFor(user)).save(cleanRecipe(await readJson(request)), id));
});

export const DELETE = route<Params>(async (_, { id }, user) => {
  await new RecipeBook(storeFor(user)).remove(id);
  return new Response(null, { status: 204 });
});
