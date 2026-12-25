import type { Settings, Theme } from '../types';
import type { Storage } from './storage';
import { storeFor, type User } from './users';

const FILE = 'settings.json';
const THEMES: Theme[] = ['panels', 'notebook', 'sketchbook'];

/** Turns whatever was sent into settings: American, without pictures and in Panels unless it says otherwise. */
export const cleanSettings = (value: unknown): Settings => ({
  measurements: (value as Settings | null)?.measurements === 'international' ? 'international' : 'american',
  pictures: (value as Settings | null)?.pictures === true,
  theme: THEMES.find((t) => t === (value as Settings | null)?.theme) ?? 'panels',
});

/**
 * What accounts from before there were themes were given, until they choose for themselves:
 * Notebook for the admin, Sketchbook and its drawings for the others. New users are saved as Panels when they are added.
 */
const givenTo = (admin: boolean): Partial<Settings> => (admin ? { theme: 'notebook' } : { theme: 'sketchbook', pictures: true });

export async function readSettings(user: User): Promise<Settings> {
  const found = await storeFor(user).get(FILE);
  const saved = found && JSON.parse(new TextDecoder().decode(found.body));
  return cleanSettings(saved?.theme ? saved : { ...saved, ...givenTo(user.admin) });
}

export async function saveSettings(store: Storage, settings: Settings): Promise<Settings> {
  await store.put(FILE, JSON.stringify(settings), 'application/json');
  return settings;
}
