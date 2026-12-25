import { after } from 'next/server';
import { cleanRecipe, RecipeBook } from '@/lib/server/recipes';
import { readJson, route } from '@/lib/server/route';
import { drawPictures } from '@/lib/server/sketch';
import { storeFor } from '@/lib/server/users';

// Pictures are drawn after the answer is sent.
export const maxDuration = 60;

export const GET = route(async (_, __, user) => {
  after(() => drawPictures(user));
  return Response.json(await new RecipeBook(storeFor(user)).list());
});

export const POST = route(async (request, _, user) => {
  after(() => drawPictures(user));
  return Response.json(await new RecipeBook(storeFor(user)).save(cleanRecipe(await readJson(request))), { status: 201 });
});
