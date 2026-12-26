import { after } from 'next/server';
import { readJson, route } from '@/lib/server/route';
import { cleanSettings, saveSettings } from '@/lib/server/settings';
import { drawPictures } from '@/lib/server/sketch';
import { storeFor } from '@/lib/server/users';

// Pictures are drawn after the answer is sent.
export const maxDuration = 60;

export const PUT = route(async (request, _, user) => {
  after(() => drawPictures(user));
  return Response.json(await saveSettings(storeFor(user), cleanSettings(await readJson(request))));
});
