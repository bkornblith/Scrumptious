import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { APP_NAME } from '@/lib/format';
import './globals.css';

export const metadata: Metadata = { title: APP_NAME, robots: { index: false }, appleWebApp: { title: APP_NAME, capable: true } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#e9eff7' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
