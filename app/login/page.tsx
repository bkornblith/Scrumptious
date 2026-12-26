import { redirect } from 'next/navigation';
import { Brand } from '@/components/Brand';
import { isPage } from '@/lib/pages';
import { currentUser } from '@/lib/server/route';
import { missingSettings } from '@/lib/server/storage';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const missing = missingSettings();
  if (!missing.length && (await currentUser())) {
    // Already signed in, such as an old app on its way to the live version.
    const { next } = await searchParams;
    redirect(typeof next === 'string' && isPage(next) ? next : '/');
  }
  return (
    <main className="login">
      <Brand />
      {missing.length > 0 ? (
        <p>
          Almost there. Add these settings to the Vercel project, then redeploy: {missing.join(', ')}.
        </p>
      ) : (
        <LoginForm />
      )}
    </main>
  );
}
