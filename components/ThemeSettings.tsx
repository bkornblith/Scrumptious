'use client';

import type { Theme } from '@/lib/types';
import { useLibrary } from './Library';

const THEMES: { value: Theme; label: string; about: string }[] = [
  { value: 'panels', label: 'Panels', about: 'White panels on pale blue' },
  { value: 'notebook', label: 'Notebook', about: 'Typed pages in a ring binder' },
  { value: 'sketchbook', label: 'Sketchbook', about: 'Handwriting in pink, and pictures as pencil sketches' },
];

export function ThemeSettings() {
  const { settings, setSettings } = useLibrary();
  return (
    <fieldset className="settings">
      <legend>
        Theme
        <span className="small">Only changes what you see, on every device you sign in on</span>
      </legend>
      <div className="themes">
        {THEMES.map((t) => (
          <label key={t.value} className={settings.theme === t.value ? 'theme-card on' : 'theme-card'}>
            <Preview theme={t.value} />
            <span className="theme-words">
              <input type="radio" name="theme" checked={settings.theme === t.value} onChange={() => setSettings({ ...settings, theme: t.value })} />
              <span>{t.label}<span className="small">{t.about}</span></span>
            </span>
          </label>
        ))}
      </div>
      {settings.theme === 'sketchbook' && !settings.pictures && <p className="small theme-hint">To see the sketches, turn on Show pictures under Recipes.</p>}
    </fieldset>
  );
}

/** A small recipe drawn in a theme, whichever theme the page is in. */
function Preview({ theme }: { theme: Theme }) {
  return (
    <span className={`mini ${theme}`} aria-hidden="true">
      <span className="mt">Cinnamon rolls</span>
      <span className="mc">
        <span>
          <span className="mi">3 cups flour</span>
          <span className="mi">1 cup milk</span>
          <span className="mi">¾ tsp salt</span>
        </span>
        <span className="ms">
          Rub the butter into the flour. Stir in the milk.
          <span className="mn">Third rack, 22 min</span>
        </span>
      </span>
    </span>
  );
}
