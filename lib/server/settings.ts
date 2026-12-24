import type { Settings } from '../types';
import type { Storage } from './storage';

const FILE = 'settings.json';

/** Turns whatever was sent into settings: American and without pictures unless it says otherwise. */
export const cleanSettings = (value: unknown): Settings => ({
  measurements: (value as Settings | null)?.measurements === 'international' ? 'international' : 'american',
  pictures: (value as Settings | null)?.pictures === true,
});

export async function readSettings(store: Storage): Promise<Settings> {
  const found = await store.get(FILE);
  return cleanSettings(found && JSON.parse(new TextDecoder().decode(found.body)));
}

export async function saveSettings(store: Storage, settings: Settings): Promise<Settings> {
  await store.put(FILE, JSON.stringify(settings), 'application/json');
  return settings;
}
