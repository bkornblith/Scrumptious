import { redirect } from 'next/navigation';
import { UserList } from '@/components/UserList';
import { currentUser } from '@/lib/server/route';

export default async function UsersPage() {
  if (!(await currentUser())?.admin) redirect('/');
  return <UserList />;
}
