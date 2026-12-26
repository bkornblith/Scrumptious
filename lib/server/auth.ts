import { createHmac, timingSafeEqual } from 'node:crypto';
import { missingSettings } from './storage';
import { ADMIN, checkPassword, findUser, type User } from './users';

export const COOKIE = 'scrumptious';

const digest = (secret: string, message: string) => createHmac('sha256', secret).update(message).digest('base64url');
const same = (a: string, b: string) => {
  // Hashing first gives both sides the same length, which timingSafeEqual needs.
  const [x, y] = [a, b].map((v) => createHmac('sha256', 'compare').update(v).digest());
  return timingSafeEqual(x, y);
};
/** The admin's password lives in the app's settings, not with the other users'. */
const adminPassword = () => process.env.APP_PASSWORD?.trim() ?? '';

/** The user with this name and password, if there is one. */
export async function signIn(name: string, password: string): Promise<User | null> {
  if (name.trim().toLowerCase() === ADMIN.name.toLowerCase()) {
    return adminPassword() !== '' && same(password.trim(), adminPassword()) ? ADMIN : null;
  }
  return checkPassword(name, password);
}

/**
 * What the cookie holds. It depends on the password, so changing a password signs
 * that person out everywhere. Others' tokens are keyed by their stored hash, which
 * nobody can guess, so a token gives away nothing about any password.
 */
export async function sessionToken(user: User): Promise<string> {
  if (user.admin) return digest(adminPassword(), 'signed in');
  const found = await findUser(user.id);
  if (!found) throw new Error('That user was just deleted');
  return `${user.id}.${digest(found.hash, 'signed in')}`;
}

const isAdmin = (cookie: string | undefined) =>
  !adminPassword() /* Only possible in development. */ || (cookie !== undefined && same(cookie, digest(adminPassword(), 'signed in')));

/** Whether this looks like someone's cookie, without reading who the users are. */
export const mayBeSignedIn = (cookie: string | undefined): boolean => missingSettings().length === 0 && (/^[\w-]+\.[\w-]+$/.test(cookie ?? '') || isAdmin(cookie));

export async function userFor(cookie: string | undefined): Promise<User | null> {
  if (missingSettings().length) return null;
  const [id, signature] = cookie?.split('.') ?? [];
  if (id && signature) {
    const found = await findUser(id);
    if (found && same(signature, digest(found.hash, 'signed in'))) return { id, name: found.name, admin: false };
  }
  return isAdmin(cookie) ? ADMIN : null;
}
