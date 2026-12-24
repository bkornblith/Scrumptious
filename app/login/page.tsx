import { Brand } from '@/components/Brand';
import { missingSettings } from '@/lib/server/storage';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export default function LoginPage() {
  const missing = missingSettings();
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
