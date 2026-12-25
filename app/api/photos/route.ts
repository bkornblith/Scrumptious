import { UserError } from '@/lib/server/errors';
import { readPhoto } from '@/lib/server/import/photos';
import { route } from '@/lib/server/route';

export const maxDuration = 60;

const MAX = 4_400_000; // Vercel refuses request bodies over 4.5 MB.

/** Reads the recipes in one photo. Nothing is saved, and the photo isn't kept. */
export const POST = route(async (request) => {
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length > MAX) throw new UserError('That photo is too big. Try one under 4 MB.', 413);
  return Response.json(await readPhoto(data));
});
