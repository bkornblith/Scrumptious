import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { UserError } from '@/lib/errors';
import type { Storage } from './storage';

// The largest picture on screen is 260 points wide, so this stays sharp on any
// display and usually comes to around 100 KB.
const SIZE = 1200;
const QUALITY = 75;

/** Shrinks a picture to a sensible size, stores it, and returns its name. */
export async function storePicture(store: Storage, data: Uint8Array): Promise<string> {
  let webp: Buffer;
  try {
    const image = sharp(data, { limitInputPixels: 60_000_000 });
    const { format } = await image.metadata();
    if (!format || !['jpeg', 'png', 'webp', 'gif', 'heif'].includes(format)) throw new Error(`Unsupported: ${format}`);
    webp = await image.rotate().resize({ width: SIZE, height: SIZE, fit: 'inside', withoutEnlargement: true }).webp({ quality: QUALITY }).toBuffer();
  } catch {
    throw new UserError('That file isn’t a picture this app can read. Try a JPEG or PNG.');
  }
  const name = `${randomUUID()}.webp`;
  await store.put(`pictures/${name}`, new Uint8Array(webp), 'image/webp');
  return name;
}
