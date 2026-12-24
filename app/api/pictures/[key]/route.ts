import { UserError } from '@/lib/server/errors';
import { PICTURE_NAME } from '@/lib/server/recipes';
import { route } from '@/lib/server/route';
import { storage } from '@/lib/server/storage';

export const GET = route<{ key: string }>(async (_, { key }) => {
  const found = PICTURE_NAME.test(key) ? await storage().get(`pictures/${key}`) : null;
  if (!found) throw new UserError('That picture isn’t here.', 404);
  // A picture's name never gets new contents, so browsers can keep it for good.
  return new Response(found.body, {
    headers: { 'content-type': 'image/webp', 'cache-control': 'private, max-age=31536000, immutable' },
  });
});
