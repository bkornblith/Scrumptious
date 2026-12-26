import { after } from 'next/server';
import { UserError } from '@/lib/errors';
import { importRecipe } from '@/lib/server/import';
import { messageFor, readJson, route } from '@/lib/server/route';
import { drawPictures } from '@/lib/server/sketch';
import { storeFor } from '@/lib/server/users';
import type { ImportUpdate } from '@/lib/types';

export const maxDuration = 60;

/** Answers with one JSON object per line, so the app can show how far the import is. */
export const POST = route(async (request, _, user) => {
  const body = (await readJson(request)) as { link?: unknown } | null;
  const link = body?.link;
  if (typeof link !== 'string') throw new UserError('That doesn’t look like a link.');

  const encoder = new TextEncoder();
  let open = true;
  let work: Promise<void> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (update: ImportUpdate) => {
        if (open) controller.enqueue(encoder.encode(`${JSON.stringify(update)}\n`));
      };
      work = (async () => {
        try {
          const { pictures, ...imported } = await importRecipe(storeFor(user), link, (stage, fraction) => send({ stage, fraction }));
          send(imported);
          // The app has the recipe by now, and only needs to hear of pictures that couldn't be copied.
          const without = await pictures.catch((error) => console.warn('Pictures left as they are:', error));
          if (without) send({ recipe: without, existed: false });
        } catch (error) {
          send({ error: messageFor(error) });
        }
        if (open) controller.close();
      })();
    },
    cancel() {
      open = false; // The page was closed; the import still finishes.
    },
  });
  after(async () => {
    await work;
    await drawPictures(user);
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store, no-transform' } });
});
