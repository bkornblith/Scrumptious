import { redirect } from 'next/navigation';
import { UserList } from '@/components/UserList';
import { currentUser } from '@/lib/server/route';

export const metadata = { title: 'Users' };

export default async function UsersPage() {
  if (!(await currentUser())?.admin) redirect('/settings');
  return <UserList />;
}
