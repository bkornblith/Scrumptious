import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { SettingsFrame } from '@/components/SettingsFrame';
import { APP_NAME } from '@/lib/format';
import { currentUser } from '@/lib/server/route';

const title = `Settings · ${APP_NAME}`;
export const metadata: Metadata = { title: { default: title, template: `%s · ${title}` } };

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/login?next=/settings');
  return <SettingsFrame admin={user.admin}>{children}</SettingsFrame>;
}
