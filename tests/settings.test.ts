import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { cleanSettings, readSettings, saveSettings } from '@/lib/server/settings';
import { FileStorage, within } from '@/lib/server/storage';

const folder = path.join(tmpdir(), `settings-${process.pid}`);
const store = within(new FileStorage(folder), 'users/before-themes/');
afterAll(() => rm(folder, { recursive: true }));

it('gives accounts from before themes one, until they choose for themselves', async () => {
  expect(await readSettings(store)).toEqual({ measurements: 'american', pictures: true, theme: 'sketchbook' });

  // Settings saved before there were themes don't name one.
  await store.put('settings.json', JSON.stringify({ measurements: 'international', pictures: false }), 'application/json');
  expect(await readSettings(store)).toEqual({ measurements: 'international', pictures: true, theme: 'sketchbook' });

  await saveSettings(store, cleanSettings({ theme: 'sketchbook', pictures: false }));
  expect(await readSettings(store)).toEqual({ measurements: 'american', pictures: false, theme: 'sketchbook' });
});

it('uses Panels for a theme it doesn’t know, such as one that was removed', async () => {
  expect(cleanSettings({ theme: 'other' }).theme).toBe('panels');
  await store.put('settings.json', JSON.stringify({ measurements: 'american', pictures: true, theme: 'notebook' }), 'application/json');
  expect(await readSettings(store)).toEqual({ measurements: 'american', pictures: true, theme: 'panels' });
});
