import { redirect } from 'next/navigation';
import { Account } from '@/components/Account';
import { currentUser } from '@/lib/server/route';

export const metadata = { title: 'Account' };

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/settings/account');
  return <Account name={user.name} admin={user.admin} />;
}
