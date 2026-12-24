'use client';

import type { Measurements } from '@/lib/types';
import { useLibrary } from './Library';

const CHOICES: { value: Measurements; label: string; about: string }[] = [
  { value: 'american', label: 'American', about: 'Cups and spoons, pounds for meat, fish and pasta, ounces for butter and chocolate' },
  { value: 'international', label: 'International', about: 'Grams, with milliliters for liquids and spoons for small amounts' },
];

export function RecipeSettings() {
  const { settings, setSettings } = useLibrary();
  return (
    <>
      <fieldset className="settings">
        <legend>
          Measurements
          <span className="small">Each recipe keeps the amounts it came with, and ~ marks an estimate</span>
        </legend>
        {CHOICES.map((c) => (
          <label key={c.value}>
            <input type="radio" name="measurements" checked={settings.measurements === c.value} onChange={() => setSettings({ ...settings, measurements: c.value })} />
            <span>{c.label}<span className="small">{c.about}</span></span>
          </label>
        ))}
      </fieldset>
      <div className="settings">
        <label className="switch">
          <span>Show pictures<span className="small" id="about-pictures">The recipe’s picture, and one beside each step that has it. They are saved either way</span></span>
          <input type="checkbox" role="switch" aria-label="Show pictures" aria-describedby="about-pictures" checked={settings.pictures} onChange={(e) => setSettings({ ...settings, pictures: e.target.checked })} />
        </label>
      </div>
    </>
  );
}
