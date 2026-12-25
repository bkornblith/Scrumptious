import { after } from 'next/server';
import { UserError } from '@/lib/server/errors';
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
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (update: ImportUpdate) => {
        if (open) controller.enqueue(encoder.encode(`${JSON.stringify(update)}\n`));
      };
      try {
        send(await importRecipe(storeFor(user), link, (stage, fraction) => send({ stage, fraction })));
      } catch (error) {
        send({ error: messageFor(error) });
      }
      if (open) controller.close();
    },
    cancel() {
      open = false; // The page was closed; the import still finishes.
    },
  });
  after(() => drawPictures(user));
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store, no-transform' } });
});
