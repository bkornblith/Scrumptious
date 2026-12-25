'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BackLink } from './BackLink';

/** The menu, in order. A new section needs a line here and a page at its address. */
const SECTIONS = [
  { href: '/settings/recipes', name: 'Recipes' },
  { href: '/settings/appearance', name: 'Appearance' },
  { href: '/settings/account', name: 'Account' },
  { href: '/settings/users', name: 'Users', adminOnly: true },
];

/** The menu beside the section that is open. Phones show one or the other. */
export function SettingsFrame({ admin, children }: { admin: boolean; children: ReactNode }) {
  const path = usePathname();
  const sections = SECTIONS.filter((s) => admin || !s.adminOnly);
  const chosen = sections.find((s) => s.href === path);
  const shown = chosen ?? sections[0];
  return (
    <main className={`page settings-page ${chosen ? 'in-section' : 'in-menu'}`}>
      <div className="bar">
        <span className="to-recipes"><BackLink /></span>
        <span className="to-menu"><BackLink href="/settings" label="Settings" /></span>
      </div>
      <h1 className="settings-title">Settings</h1>
      <div className="settings-columns">
        <nav className="settings-menu" aria-label="Settings sections">
          {sections.map((s) => (
            <Link key={s.href} href={s.href} aria-current={s === shown ? 'page' : undefined}>
              {s.name}
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          ))}
        </nav>
        <section className="settings-section" aria-labelledby="section-title">
          <h2 id="section-title">{shown.name}</h2>
          {children}
        </section>
      </div>
    </main>
  );
}
