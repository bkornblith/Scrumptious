import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { cleanSettings, readSettings, saveSettings } from '@/lib/server/settings';
import { storeFor } from '@/lib/server/users';

const admin = { id: 'admin', name: 'Ben', admin: true };
const user = { id: 'before-themes', name: 'Sample', admin: false };

beforeAll(async () => {
  process.env.DATA_DIR = await mkdtemp(path.join(tmpdir(), 'settings-'));
});

it('gives accounts from before themes one, until they choose for themselves', async () => {
  expect(await readSettings(admin)).toEqual({ measurements: 'american', pictures: false, theme: 'notebook' });
  expect(await readSettings(user)).toEqual({ measurements: 'american', pictures: true, theme: 'sketchbook' });

  // Settings saved before there were themes don't name one.
  await storeFor(user).put('settings.json', JSON.stringify({ measurements: 'international', pictures: false }), 'application/json');
  expect(await readSettings(user)).toEqual({ measurements: 'international', pictures: true, theme: 'sketchbook' });

  await saveSettings(storeFor(user), cleanSettings({ theme: 'sketchbook', pictures: false }));
  expect(await readSettings(user)).toEqual({ measurements: 'american', pictures: false, theme: 'sketchbook' });
});

it('uses Panels for a theme it doesn’t know', () => {
  expect(cleanSettings({ theme: 'other' }).theme).toBe('panels');
});
