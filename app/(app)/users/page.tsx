import { redirect } from 'next/navigation';

/** Where Users was before it moved into Settings. */
export default function OldUsersPage() {
  redirect('/settings/users');
}
