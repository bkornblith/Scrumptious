import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import type { UserSummary } from '../types';
import { UserError } from '@/lib/errors';
import { GROCERIES } from './groceries';
import { RecipeBook } from './recipes';
import { cleanSettings, saveSettings } from './settings';
import { SKETCHES, storage, updateJson, within, type Storage } from './storage';

export type User = { id: string; name: string; admin: boolean };
/** How a user is kept in users.json. The admin isn't in there. */
type StoredUser = { id: string; name: string; salt: string; hash: string };

/** Always exists, and signs in with APP_PASSWORD. */
export const ADMIN: User = { id: 'admin', name: 'Ben', admin: true };

const FILE = 'users.json';
const SHORTEST = 8;

const hashOf = (password: string, salt: string) =>
  new Promise<string>((done, fail) => {
    scrypt(password, salt, 32, { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => (error ? fail(error) : done(key.toString('base64url'))));
  });

async function newPassword(value: unknown): Promise<{ salt: string; hash: string }> {
  const password = typeof value === 'string' ? value.trim() : '';
  if (password.length < SHORTEST) throw new UserError(`Use at least ${SHORTEST} characters for the password.`);
  if (password.length > 200) throw new UserError('That password is too long.');
  const salt = randomBytes(16).toString('base64url');
  return { salt, hash: await hashOf(password, salt) };
}

const cleanName = (value: unknown) => (typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '');
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const gone = () => new UserError('That user isn’t here any more.', 404);

async function readUsers(): Promise<StoredUser[]> {
  const found = await storage().get(FILE);
  return found ? JSON.parse(new TextDecoder().decode(found.body)) : [];
}
const changeUsers = (change: (all: StoredUser[]) => StoredUser[]) => updateJson<StoredUser[]>(storage(), FILE, () => [], change);

/** Where a user's recipes, pictures, settings and grocery list are. The admin's sit at the top, where they were before there were users. */
export const storeFor = (user: Pick<User, 'id' | 'admin'>): Storage => (user.admin ? storage() : within(storage(), `users/${user.id}/`));

export const findUser = async (id: string) => (await readUsers()).find((u) => u.id === id);

export async function checkPassword(name: string, password: string): Promise<User | null> {
  const found = (await readUsers()).find((u) => sameName(u.name, cleanName(name)));
  // An unknown name takes as long as a wrong password, so names can't be probed.
  const hash = await hashOf(password.trim().slice(0, 200), found?.salt ?? 'nobody');
  return found && timingSafeEqual(Buffer.from(hash), Buffer.from(found.hash)) ? { id: found.id, name: found.name, admin: false } : null;
}

export async function listUsers(): Promise<UserSummary[]> {
  const others = (await readUsers()).map(({ id, name }) => ({ id, name, admin: false })).sort((a, b) => a.name.localeCompare(b.name));
  return Promise.all([ADMIN, ...others].map(async (user) => ({ ...user, recipes: (await new RecipeBook(storeFor(user)).list()).length })));
}

export async function addUser(nameSent: unknown, password: unknown): Promise<UserSummary> {
  const name = cleanName(nameSent);
  if (!name) throw new UserError('Give them a username first.');
  if (name.length > 40) throw new UserError('That username is too long.');
  const user: StoredUser = { id: randomUUID(), name, ...(await newPassword(password)) };
  await changeUsers((all) => {
    if ([ADMIN, ...all].some((u) => sameName(u.name, name))) throw new UserError(`There is already a user called ${name}.`, 409);
    return [...all, user];
  });
  await saveSettings(storeFor({ id: user.id, admin: false }), cleanSettings({}));
  return { id: user.id, name, admin: false, recipes: 0 };
}

export async function setPassword(id: string, password: unknown): Promise<void> {
  const secret = await newPassword(password);
  await changeUsers((all) => {
    if (!all.some((u) => u.id === id)) throw gone();
    return all.map((u) => (u.id === id ? { ...u, ...secret } : u));
  });
}

/** Deletes a user along with their recipes, pictures, settings and grocery list. */
export async function removeUser(id: string): Promise<void> {
  // The account goes first, so nothing new is saved while the files are deleted.
  await changeUsers((all) => {
    if (!all.some((u) => u.id === id)) throw gone();
    return all.filter((u) => u.id !== id);
  });
  const store = storeFor({ id, admin: false });
  const keys = [...(await store.list('recipes/')), ...(await store.list('pictures/')), ...(await store.list(SKETCHES)), 'index.json', 'settings.json', GROCERIES];
  for (let i = 0; i < keys.length; i += 20) await Promise.all(keys.slice(i, i + 20).map((key) => store.delete(key)));
}
