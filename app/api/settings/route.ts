import { readJson, route } from '@/lib/server/route';
import { cleanSettings, readSettings, saveSettings } from '@/lib/server/settings';

export const GET = route(async () => Response.json(await readSettings()));

export const PUT = route(async (request) => Response.json(await saveSettings(cleanSettings(await readJson(request)))));
