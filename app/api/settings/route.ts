import { readJson, route } from '@/lib/server/route';
import { cleanSettings, readSettings, saveSettings } from '@/lib/server/settings';
import { storeFor } from '@/lib/server/users';

export const GET = route(async (_, __, user) => Response.json(await readSettings(storeFor(user))));

export const PUT = route(async (request, _, user) => Response.json(await saveSettings(storeFor(user), cleanSettings(await readJson(request)))));
