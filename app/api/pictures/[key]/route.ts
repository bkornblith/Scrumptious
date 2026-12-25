import { UserError } from '@/lib/server/errors';
import { PICTURE_NAME } from '@/lib/server/recipes';
import { route } from '@/lib/server/route';
import { sketch } from '@/lib/server/sketch';
import { storeFor } from '@/lib/server/users';

export const GET = route<{ key: string }>(async (request, { key }, user) => {
  const found = PICTURE_NAME.test(key) ? await storeFor(user).get(`pictures/${key}`) : null;
  if (!found) throw new UserError('That picture isn’t here.', 404);
  // A picture's name never gets new contents, so browsers can keep it, or its sketch, for good.
  const body = new URL(request.url).searchParams.has('sketch') ? await sketch(found.body) : found.body;
  return new Response(body, {
    headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=31536000, immutable' },
  });
});
