import { UserError } from '@/lib/server/errors';
import { importRecipe } from '@/lib/server/import';
import { readJson, route } from '@/lib/server/route';

export const maxDuration = 60;

export const POST = route(async (request) => {
  const body = (await readJson(request)) as { link?: unknown } | null;
  if (typeof body?.link !== 'string') throw new UserError('That doesn’t look like a link.');
  return Response.json(await importRecipe(body.link));
});
