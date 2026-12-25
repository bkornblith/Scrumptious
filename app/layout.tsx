import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { APP_NAME } from '@/lib/format';
import { AROUND, FIRST_THEME } from '@/lib/client/settings';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/courier-prime/latin-700.css';
import '@fontsource/cedarville-cursive/latin-400.css';
import '@fontsource/coming-soon/latin-400.css';
import '@fontsource/sacramento/latin-400.css';
import './globals.css';
import './themes/written.css';
import './themes/notebook.css';
import './themes/sketchbook.css';

export const metadata: Metadata = { title: APP_NAME, robots: { index: false }, appleWebApp: { title: APP_NAME, capable: true } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Here and not in viewport, because Next would put the first color back whenever a page opens. */}
        <meta name="theme-color" content={AROUND.panels} suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: FIRST_THEME }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
