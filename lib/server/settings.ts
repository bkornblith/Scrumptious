import type { Settings } from '../types';
import type { Storage } from './storage';

const FILE = 'settings.json';

/** Turns whatever was sent into settings: American, without pictures and in Panels unless it says otherwise. */
export const cleanSettings = (value: unknown): Settings => ({
  measurements: (value as Settings | null)?.measurements === 'international' ? 'international' : 'american',
  pictures: (value as Settings | null)?.pictures === true,
  theme: (value as Settings | null)?.theme === 'notebook' ? 'notebook' : 'panels',
});

/** Everyone who was here before there were themes was given Notebook. New users are saved as Panels when they are added. */
const BEFORE_THEMES: Partial<Settings> = { theme: 'notebook' };

export async function readSettings(store: Storage): Promise<Settings> {
  const found = await store.get(FILE);
  return cleanSettings({ ...BEFORE_THEMES, ...(found && JSON.parse(new TextDecoder().decode(found.body))) });
}

export async function saveSettings(store: Storage, settings: Settings): Promise<Settings> {
  await store.put(FILE, JSON.stringify(settings), 'application/json');
  return settings;
}
