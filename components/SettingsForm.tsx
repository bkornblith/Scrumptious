'use client';

import { useEffect } from 'react';
import { APP_NAME } from '@/lib/format';
import type { Layout, Measurements } from '@/lib/types';
import { Account } from './Account';
import { BackLink } from './BackLink';
import { useLibrary } from './Library';

const CHOICES: { value: Measurements; label: string; about: string }[] = [
  { value: 'american', label: 'American', about: 'Cups and spoons, pounds for meat, fish and pasta, ounces for butter and chocolate' },
  { value: 'international', label: 'International', about: 'Grams, with milliliters for liquids and spoons for small amounts' },
];

const LAYOUTS: { value: Layout; label: string; about: string }[] = [
  { value: 'traditional', label: 'Traditional', about: 'The ingredients in a list, with the steps written out beside them' },
  { value: 'table', label: 'Table', about: 'One row for each ingredient, and what to do with it to the right. Boxes join up where things are combined' },
];

const PICTURES = [
  { value: false, label: 'No pictures', about: 'Recipes show only their ingredients and steps' },
  { value: true, label: 'Show pictures', about: 'The recipe’s picture, and one beside each step that has it' },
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
            <input type="radio" name="measurements" checked={settings.measurements === c.value} onChange={() => setSettings({ ...settings, measurements: c.value })} />
            <span>{c.label}<span className="small">{c.about}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="small">This changes how ingredients are shown. Each recipe keeps the amounts it came with, and ~ marks an estimate.</p>
      <fieldset className="settings">
        <legend>Recipe layout</legend>
        {LAYOUTS.map((c) => (
          <label key={c.value}>
            <input type="radio" name="layout" checked={settings.layout === c.value} onChange={() => setSettings({ ...settings, layout: c.value })} />
            <span>{c.label}<span className="small">{c.about}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="small">Recipes whose steps don’t fit a table are still shown the traditional way.</p>
      <fieldset className="settings">
        <legend>Pictures</legend>
        {PICTURES.map((c) => (
          <label key={c.label}>
            <input type="radio" name="pictures" checked={settings.pictures === c.value} onChange={() => setSettings({ ...settings, pictures: c.value })} />
            <span>{c.label}<span className="small">{c.about}</span></span>
          </label>
        ))}
      </fieldset>
      <p className="small">Pictures are saved with each recipe either way, so you can switch at any time.</p>
      <Account name={name} admin={admin} />
    </main>
  );
}
