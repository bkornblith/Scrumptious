import type { ReactNode } from 'react';
import { LibraryProvider } from '@/components/Library';
import { Sheets } from '@/components/Sheets';

export default function AppLayout({ children }: { children: ReactNode }) {
  return <LibraryProvider>{children}<Sheets /></LibraryProvider>;
}
