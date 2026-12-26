import { randomUUID } from 'node:crypto';
import { UserError } from '@/lib/errors';
import { loadSharp } from './sharp';
import type { Storage } from './storage';

// The largest picture on screen is 260 points wide, so this stays sharp on any
// display and usually comes to around 100 KB.
const SIZE = 1200;
const QUALITY = 75;

export const newPictureName = () => `${randomUUID()}.webp`;

/** Shrinks a picture to a sensible size, stores it, and returns its name. A name that is taken keeps the picture it has. */
export async function storePicture(store: Storage, data: Uint8Array, name = newPictureName()): Promise<string> {
  const sharp = await loadSharp();
  let webp: Buffer;
  try {
    const image = sharp(data, { limitInputPixels: 60_000_000 });
    const { format } = await image.metadata();
    if (!format || !['jpeg', 'png', 'webp', 'gif', 'heif'].includes(format)) throw new Error(`Unsupported: ${format}`);
    webp = await image.rotate().resize({ width: SIZE, height: SIZE, fit: 'inside', withoutEnlargement: true }).webp({ quality: QUALITY }).toBuffer();
  } catch {
    throw new UserError('That file isn’t a picture this app can read. Try a JPEG or PNG.');
  }
  await store.put(`pictures/${name}`, new Uint8Array(webp), 'image/webp', { ifAbsent: true });
  return name;
}
