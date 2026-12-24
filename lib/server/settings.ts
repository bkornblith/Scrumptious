import type { Settings } from '../types';
import { storage } from './storage';

const FILE = 'settings.json';

/** Turns whatever was sent into settings, American unless it says otherwise. */
export const cleanSettings = (value: unknown): Settings => ({
  measurements: (value as Settings | null)?.measurements === 'international' ? 'international' : 'american',
});

export async function readSettings(): Promise<Settings> {
  const found = await storage().get(FILE);
  return cleanSettings(found && JSON.parse(new TextDecoder().decode(found.body)));
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  await storage().put(FILE, JSON.stringify(settings), 'application/json');
  return settings;
}
