import { cookies } from 'next/headers';
import { COOKIE, isSignedIn } from './auth';
import { UserError } from './errors';

type Handler<P> = (request: Request, params: P) => Promise<Response>;

/** Wraps an API handler with the sign-in check and readable errors. */
export function route<P = Record<string, never>>(handler: Handler<P>) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    if (!isSignedIn((await cookies()).get(COOKIE)?.value)) return Response.json({ error: 'Please sign in again.' }, { status: 401 });
    try {
      return await handler(request, await context.params);
    } catch (error) {
      if (error instanceof UserError) return Response.json({ error: error.message }, { status: error.status });
      console.error(error);
      return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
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
