import { cookies } from 'next/headers';
import { COOKIE } from '@/lib/cookie';

export async function POST() {
  (await cookies()).delete(COOKIE);
  return new Response(null, { status: 204 });
}
