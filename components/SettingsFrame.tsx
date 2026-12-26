'use client';

import { useEffect } from 'react';
import { go } from '@/lib/client/navigate';
import { APP_NAME } from '@/lib/format';
import { Account } from './Account';
import { BackLink } from './BackLink';
import { useLibrary } from './Library';
import { Link } from './Link';
import { RecipeSettings } from './RecipeSettings';
import { ThemeSettings } from './ThemeSettings';
import { loadUsers, UserList } from './UserList';
import { Working } from './Working';

/** The menu, in order. A new section needs a line here, and its address in lib/pages.ts. */
const SECTIONS = [
  { href: '/settings/recipes', name: 'Recipes', Section: RecipeSettings },
  { href: '/settings/appearance', name: 'Appearance', Section: ThemeSettings },
  { href: '/settings/account', name: 'Account', Section: Account },
  { href: '/settings/users', name: 'Users', Section: UserList, adminOnly: true },
];

/** The menu beside the section that is open. Phones show one or the other. */
export function SettingsFrame({ path }: { path: string }) {
  const { me } = useLibrary();
  const admin = me?.admin ?? false;
  const sections = SECTIONS.filter((s) => admin || !s.adminOnly);
  const chosen = sections.find((s) => s.href === path);
  const shown = chosen ?? sections[0];
  useEffect(() => {
    document.title = chosen ? `${chosen.name} · Settings · ${APP_NAME}` : `Settings · ${APP_NAME}`;
  }, [chosen]);
  // Not a section, or not one for this person.
  const lost = !!me && !chosen && path !== '/settings';
  useEffect(() => {
    if (lost) go('/settings', { replace: true });
  }, [lost]);
  // So they are there by the time Users is opened.
  useEffect(() => {
    if (admin) loadUsers().catch(() => {});
  }, [admin]);
  return (
    <main className={`page settings-page ${chosen ? 'in-section' : 'in-menu'}`}>
      <div className="bar">
        <span className="to-recipes"><BackLink /></span>
        <span className="to-menu"><BackLink href="/settings" label="Settings" /></span>
        <Working />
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
          <shown.Section />
        </section>
      </div>
    </main>
  );
}
