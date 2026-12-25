import { UserError } from '@/lib/server/errors';
import { PICTURE_NAME } from '@/lib/server/recipes';
import { route } from '@/lib/server/route';
import { sketchOf } from '@/lib/server/sketch';
import { storeFor } from '@/lib/server/users';

// The first look at a picture in Sketchbook waits for it to be drawn.
export const maxDuration = 60;

export const GET = route<{ key: string }>(async (request, { key }, user) => {
  const store = storeFor(user);
  const found = PICTURE_NAME.test(key) ? await store.get(`pictures/${key}`) : null;
  if (!found) throw new UserError('That picture isn’t here.', 404);
  // A picture's name never gets new contents, so browsers can keep it, or its sketch, for good.
  let keep = 'private, max-age=31536000, immutable';
  let body = found.body;
  if (new URL(request.url).searchParams.has('sketch')) {
    try {
      body = await sketchOf(store, key, found.body);
    } catch (error) {
      console.error('Showed a photo, as it couldn’t be drawn:', error);
      keep = 'no-store';
    }
  }
  return new Response(body, { headers: { 'content-type': 'image/webp', 'cache-control': keep } });
});
