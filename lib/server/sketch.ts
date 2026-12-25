import sharp from 'sharp';
import { readSettings } from './settings';
import { SKETCHES, storage, updateJson } from './storage';
import { storeFor, type User } from './users';

// Has Cloudflare's image AI redraw a photo the way someone would in a recipe journal.

const MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const PROMPT =
  'Redraw the food in this photo as a hand-drawn illustration in a recipe journal. Draw only the food, centered on a plain pure white background, with no table, no shadow and no text. ' +
  'Thin black ink outlines drawn by hand, and warm, natural colors filled in with soft layered colored pencil and visible paper grain.';
/** The largest photo the model takes. */
const LOOK = 512;
/** Anything up to 1024 costs the same. */
const SIZE = 1024;
const TIMEOUT = 30_000;
/** One drawing uses about 126 of the 10,000 free units a day, which imports need too. */
const A_DAY = 30;
const TIMES = 'sketch-times.json';

/** No new drawing is started after this long, so the server has time to finish the last one. */
const TIME = 25_000;

const drawing = new Set<string>();

/**
 * Draws the pictures of someone using Sketchbook that aren't drawn yet, so that they are ready before a recipe is
 * opened. Runs after an answer is sent. What it can't finish is left for the next time.
 */
export async function drawPictures(user: User): Promise<void> {
  if (!process.env.CLOUDFLARE_AI_TOKEN || !process.env.R2_ACCOUNT_ID || drawing.has(user.id)) return;
  drawing.add(user.id);
  const started = Date.now();
  try {
    const store = storeFor(user);
    if ((await readSettings(store)).theme !== 'sketchbook') return;
    const [pictures, sketches] = await Promise.all([store.list('pictures/'), store.list(SKETCHES)]);
    const drawn = new Set(sketches.map((key) => key.slice(SKETCHES.length)));
    for (const key of pictures) {
      const name = key.slice('pictures/'.length);
      if (drawn.has(name)) continue;
      if (Date.now() - started > TIME || (await drawnToday()) >= A_DAY) return;
      // Someone else may have deleted or drawn it since the list was made.
      const photo = await store.get(key);
      if (!photo || (await store.get(SKETCHES + name))) continue;
      const answer = await redraw(photo.body);
      await countOne();
      await store.put(SKETCHES + name, await cutOut(answer), 'image/webp');
    }
  } catch (error) {
    console.warn('Pictures left to draw:', error instanceof Error ? error.message : error);
  } finally {
    drawing.delete(user.id);
  }
}

// Cloudflare says its free units start again at midnight UTC, but it has refused requests until 24 hours after they were used.
const recent = (times: number[]) => times.filter((time) => time > Date.now() - 24 * 60 * 60 * 1000);

async function drawnToday(): Promise<number> {
  const found = await storage().get(TIMES);
  return found ? recent(JSON.parse(new TextDecoder().decode(found.body))).length : 0;
}

const countOne = () => updateJson<number[]>(storage(), TIMES, () => [], (times) => [...recent(times), Date.now()]);

export async function redraw(photo: Uint8Array): Promise<Uint8Array> {
  const { data, info } = await sharp(photo).flatten({ background: '#fff' }).resize({ width: LOOK, height: LOOK, fit: 'inside' }).jpeg({ quality: 90 }).toBuffer({ resolveWithObject: true });
  const scale = SIZE / Math.max(info.width, info.height);
  const side = (length: number) => String(Math.max(256, Math.round((length * scale) / 16) * 16));
  const form = new FormData();
  form.set('prompt', PROMPT);
  form.set('input_image_0', new Blob([new Uint8Array(data)], { type: 'image/jpeg' }), 'photo.jpg');
  form.set('width', side(info.width));
  form.set('height', side(info.height));
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.R2_ACCOUNT_ID}/ai/run/${MODEL}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.CLOUDFLARE_AI_TOKEN}` },
    body: form,
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) throw new Error(`Cloudflare AI answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const { result } = (await response.json()) as { result?: { image?: string } };
  if (!result?.image) throw new Error('Cloudflare AI sent no picture');
  return Buffer.from(result.image, 'base64');
}

/** Clears the white around a drawing, so the page shows behind it, and trims what is left. */
export async function cutOut(drawing: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const { data, info } = await sharp(drawing).removeAlpha().toColorspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const lightness = (i: number) => Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  // Only white that reaches the edge is cleared, so white food stays white.
  const seen = new Uint8Array(width * height);
  const todo: number[] = [];
  const look = (i: number) => {
    if (seen[i] || lightness(i) < 225) return;
    seen[i] = 1;
    todo.push(i);
  };
  for (let x = 0; x < width; x++) [x, (height - 1) * width + x].forEach(look);
  for (let y = 0; y < height; y++) [y * width, y * width + width - 1].forEach(look);
  let [left, top, right, bottom] = [width, height, -1, -1];
  while (todo.length) {
    const i = todo.pop()!;
    const x = i % width;
    if (x > 0) look(i - 1);
    if (x < width - 1) look(i + 1);
    if (i >= width) look(i - width);
    if (i < width * (height - 1)) look(i + width);
    data[i * 4 + 3] = Math.max(0, Math.min(255, (248 - lightness(i)) * 11));
  }
  for (let i = 0; i < seen.length; i++) {
    if (data[i * 4 + 3] < 128) continue;
    left = Math.min(left, i % width);
    right = Math.max(right, i % width);
    top = Math.min(top, Math.floor(i / width));
    bottom = Math.max(bottom, Math.floor(i / width));
  }
  if (right < left) throw new Error('The drawing came back empty');
  const cut = await sharp(data, { raw: { width, height, channels: 4 } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .webp({ quality: 82 })
    .toBuffer();
  return new Uint8Array(cut);
}
