import { UserError } from '@/lib/errors';
import { PICTURE_NAME } from '@/lib/recipe';
import { storePicture } from '@/lib/server/pictures';
import { route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

const MAX = 4_400_000; // Vercel refuses request bodies over 4.5 MB.

export const POST = route(async (request, _, user) => {
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length > MAX) throw new UserError('That picture is too big. Try one under 4 MB.', 413);
  // The app picks the name, so it can save the recipe before the picture is here. Older versions of it don't.
  const name = new URL(request.url).searchParams.get('name') ?? undefined;
  if (name !== undefined && !PICTURE_NAME.test(name)) throw new UserError('That picture can’t be saved under that name.');
  return Response.json({ picture: await storePicture(storeFor(user), data, name) }, { status: 201 });
});
