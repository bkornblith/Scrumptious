import { redirect } from 'next/navigation';
import { SettingsForm } from '@/components/SettingsForm';
import { currentUser } from '@/lib/server/route';

export default async function SettingsPage() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/settings');
  return <SettingsForm name={user.name} admin={user.admin} />;
}
