import { UserError } from '@/lib/server/errors';
import { storePicture } from '@/lib/server/pictures';
import { route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

const MAX = 4_400_000; // Vercel refuses request bodies over 4.5 MB.

export const POST = route(async (request, _, user) => {
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length > MAX) throw new UserError('That picture is too big. Try one under 4 MB.', 413);
  return Response.json({ picture: await storePicture(storeFor(user), data) }, { status: 201 });
});
