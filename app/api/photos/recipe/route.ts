import { savePhotoRecipe } from '@/lib/server/import/photos';
import { readJson, route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

/** Saves a recipe read in a photo, once it is approved. */
export const POST = route(async (request, _, user) =>
  Response.json(await savePhotoRecipe(storeFor(user), await readJson(request)), { status: 201 }));
