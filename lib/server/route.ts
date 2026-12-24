import { cookies } from 'next/headers';
import { COOKIE, isSignedIn } from './auth';
import { UserError } from './errors';

type Handler<P> = (request: Request, params: P) => Promise<Response>;

/** What to tell the person. Anything unexpected is logged and kept vague. */
export function messageFor(error: unknown): string {
  if (error instanceof UserError) return error.message;
  console.error(error);
  return 'Something went wrong. Please try again.';
}

/** Wraps an API handler with the sign-in check and readable errors. */
export function route<P = Record<string, never>>(handler: Handler<P>) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    if (!isSignedIn((await cookies()).get(COOKIE)?.value)) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
    try {
      return await handler(request, await context.params);
    } catch (error) {
      return Response.json({ error: messageFor(error) }, { status: error instanceof UserError ? error.status : 500 });
    }
  };
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new UserError('That request couldn’t be read.');
  }
}
