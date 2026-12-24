'use client';

import { useEffect } from 'react';
import { APP_NAME } from '@/lib/format';
import type { Measurements } from '@/lib/types';
import { Account } from './Account';
import { BackLink } from './BackLink';
import { useLibrary } from './Library';

const CHOICES: { value: Measurements; label: string; about: string }[] = [
  { value: 'american', label: 'American', about: 'Cups and spoons, pounds for meat, fish and pasta, ounces for butter and chocolate' },
  { value: 'international', label: 'International', about: 'Grams, with milliliters for liquids and spoons for small amounts' },
];

export function SettingsForm({ name, admin }: { name: string; admin: boolean }) {
  const { settings, setSettings } = useLibrary();
  useEffect(() => {
    document.title = `Settings · ${APP_NAME}`;
  }, []);
  return (
    <main className="page">
      <div className="bar"><BackLink /></div>
      <h1 className="settings-title">Settings</h1>
      <fieldset className="settings">
        <legend>Measurements</legend>
        {CHOICES.map((c) => (
          <label key={c.value}>
            <input type="radio" name="measurements" checked={settings.measurements === c.value} onChange={() => setSettings({ measurements: c.value })} />
            <span>{c.label}<span className="small">{c.about}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="small">This changes how ingredients are shown. Each recipe keeps the amounts it came with, and ~ marks an estimate.</p>
      <Account name={name} admin={admin} />
    </main>
  );
}
