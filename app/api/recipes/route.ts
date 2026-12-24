import { cleanRecipe, RecipeBook } from '@/lib/server/recipes';
import { readJson, route } from '@/lib/server/route';

export const GET = route(async () => Response.json(await new RecipeBook().list()));

export const POST = route(async (request) =>
  Response.json(await new RecipeBook().save(cleanRecipe(await readJson(request))), { status: 201 }),
);
