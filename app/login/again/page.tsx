import { redirect } from 'next/navigation';
import { isPage } from '@/lib/pages';
import { currentUser } from '@/lib/server/route';
import LoginPage from '../page';

export const dynamic = 'force-dynamic';

/** The sign-in page for a browser that has a cookie. Someone still signed in, such as an old app on its way to the live version, goes on to the app. */
export default async function LoginAgainPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  if (await currentUser()) {
    const { next } = await searchParams;
    redirect(typeof next === 'string' && isPage(next) ? next : '/');
  }
  return <LoginPage />;
}
