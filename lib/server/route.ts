import { cookies } from 'next/headers';
import { sessionToken, userFor } from './auth';
import { COOKIE } from '@/lib/cookie';
import { UserError } from '@/lib/errors';
import type { User } from './users';

type Handler<P> = (request: Request, params: P, user: User) => Promise<Response>;

/** What to tell the person. Anything unexpected is logged and kept vague. */
export function messageFor(error: unknown): string {
  if (error instanceof UserError) return error.message;
  console.error(error);
  return 'Something went wrong. Please try again.';
}

export const currentUser = async () => userFor((await cookies()).get(COOKIE)?.value);

/** Keeps this browser signed in as the user. */
export async function startSession(request: Request, user: User): Promise<void> {
  (await cookies()).set(COOKIE, await sessionToken(user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: new URL(request.url).protocol === 'https:',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
}

/** Wraps an API handler with the sign-in check and readable errors. */
export function route<P = Record<string, never>>(handler: Handler<P>) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    try {
      const user = await currentUser();
      if (!user) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
      return await handler(request, await context.params, user);
    } catch (error) {
      return Response.json({ error: messageFor(error) }, { status: error instanceof UserError ? error.status : 500 });
    }
  };
}

/**
 * Moves an app from before versions updated themselves to the live one. It takes this answer to mean that it is signed
 * out, and loads the sign-in page, which sends it back as the live version. It keeps unsent changes and cooking progress.
 */
export const moveOldApp = () => Response.json({ error: 'There is a newer version. Please open the app again.' }, { status: 401 });

/** The same, for what only the admin may do. */
export const adminRoute = <P = Record<string, never>>(handler: Handler<P>) =>
  route<P>(async (request, params, user) => {
    if (!user.admin) throw new UserError('Only the admin can do that.', 403);
    return handler(request, params, user);
  });

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new UserError('That request couldn’t be read.');
  }
}
