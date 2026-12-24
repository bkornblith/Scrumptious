import { createHmac, timingSafeEqual } from 'node:crypto';
import { missingSettings } from './storage';

export const COOKIE = 'scrumptious';

const digest = (secret: string, message: string) => createHmac('sha256', secret).update(message).digest('base64url');
const same = (a: string, b: string) => {
  // Hashing first gives both sides the same length, which timingSafeEqual needs.
  const [x, y] = [a, b].map((v) => createHmac('sha256', 'compare').update(v).digest());
  return timingSafeEqual(x, y);
};
const password = () => process.env.APP_PASSWORD?.trim() ?? '';

export const passwordMatches = (attempt: string) => password() !== '' && same(attempt.trim(), password());

/** The cookie depends on the password, so changing the password signs everyone out. */
export const sessionToken = () => digest(password(), 'signed in');

export function isSignedIn(cookie: string | undefined): boolean {
  if (missingSettings().length) return false;
  if (!password()) return true; // Only possible in development.
  return cookie !== undefined && same(cookie, sessionToken());
}
