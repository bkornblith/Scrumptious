import type { ReactNode } from 'react';
import { LibraryProvider } from '@/components/Library';

export default function AppLayout({ children }: { children: ReactNode }) {
  return <LibraryProvider>{children}</LibraryProvider>;
}
