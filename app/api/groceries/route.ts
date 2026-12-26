import { changeGroceries, cleanChange } from '@/lib/server/groceries';
import { moveOldApp, readJson, route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

export const PATCH = route(async (request, _, user) => Response.json(await changeGroceries(storeFor(user), cleanChange(await readJson(request)))));

/** Only asked by apps from before there was one request for everything, when they come back on screen with nothing left to send. */
export const GET = route(async () => moveOldApp());
