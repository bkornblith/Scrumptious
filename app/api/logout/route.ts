import { cookies } from 'next/headers';
import { COOKIE } from '@/lib/server/auth';

export async function POST() {
  (await cookies()).delete(COOKIE);
  return new Response(null, { status: 204 });
}
