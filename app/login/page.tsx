import { Brand } from '@/components/Brand';
import { LoginForm } from './LoginForm';

/** The same for everyone, so the server has no work with it. A browser with a cookie gets ./again instead (see next.config.ts). */
export default function LoginPage() {
  return <main className="login"><Brand /><LoginForm /></main>;
}
