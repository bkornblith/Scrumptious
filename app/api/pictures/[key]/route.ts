import { UserError } from '@/lib/server/errors';
import { PICTURE_NAME } from '@/lib/server/recipes';
import { route } from '@/lib/server/route';
import { SKETCHES } from '@/lib/server/storage';
import { storeFor } from '@/lib/server/users';

export const GET = route<{ key: string }>(async (request, { key }, user) => {
  const store = storeFor(user);
  const found = PICTURE_NAME.test(key) ? await store.get(`pictures/${key}`) : null;
  if (!found) throw new UserError('That picture isn’t here.', 404);
  // A picture's name never gets new contents, so browsers can keep it, or its sketch, for good.
  let keep = 'private, max-age=31536000, immutable';
  let body = found.body;
  if (new URL(request.url).searchParams.has('sketch')) {
    const drawn = await store.get(SKETCHES + key);
    // Without a drawing the photo is shown for now, and browsers ask again next time.
    if (drawn) body = drawn.body;
    else keep = 'no-store';
  }
  return new Response(body, { headers: { 'content-type': 'image/webp', 'cache-control': keep } });
});
