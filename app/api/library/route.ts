import { after } from 'next/server';
import { readGroceries } from '@/lib/server/groceries';
import { RecipeBook } from '@/lib/server/recipes';
import { route } from '@/lib/server/route';
import { readSettings } from '@/lib/server/settings';
import { drawPictures } from '@/lib/server/sketch';
import { storeFor } from '@/lib/server/users';
import type { LibraryAnswer } from '@/lib/types';

// Pictures are drawn after the answer is sent.
export const maxDuration = 60;

/** One request for everything the app opens with, so it takes one trip and one look at who is asking. */
export const GET = route(async (_, __, me) => {
  after(() => drawPictures(me));
  const store = storeFor(me);
  const [recipes, groceries, settings] = await Promise.all([new RecipeBook(store).list(), readGroceries(store), readSettings(store)]);
  return Response.json({ me, recipes, groceries, settings } satisfies LibraryAnswer);
});
