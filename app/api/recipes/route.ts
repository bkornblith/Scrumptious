import { cleanRecipe, RecipeBook } from '@/lib/server/recipes';
import { readJson, route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

export const GET = route(async (_, __, user) => Response.json(await new RecipeBook(storeFor(user)).list()));

export const POST = route(async (request, _, user) =>
  Response.json(await new RecipeBook(storeFor(user)).save(cleanRecipe(await readJson(request))), { status: 201 }),
);
