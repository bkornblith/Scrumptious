import { changeGroceries, cleanChange, readGroceries } from '@/lib/server/groceries';
import { readJson, route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

export const GET = route(async (_, __, user) => Response.json(await readGroceries(storeFor(user))));

export const PATCH = route(async (request, _, user) => Response.json(await changeGroceries(storeFor(user), cleanChange(await readJson(request)))));
