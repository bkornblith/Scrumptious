import { changeGroceries, cleanChange } from '@/lib/server/groceries';
import { readJson, route } from '@/lib/server/route';
import { storeFor } from '@/lib/server/users';

export const PATCH = route(async (request, _, user) => Response.json(await changeGroceries(storeFor(user), cleanChange(await readJson(request)))));
