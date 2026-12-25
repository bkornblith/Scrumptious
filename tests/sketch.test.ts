import sharp from 'sharp';
import { expect, it } from 'vitest';
import { sketch } from '@/lib/server/sketch';

const onWhite = (svg: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#eee"/>${svg}</svg>`)).webp().toBuffer();
const clear = async (drawing: Uint8Array) => {
  const { data, info } = await sharp(drawing).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { ...info, clearAt: (x: number, y: number) => data[(Math.floor(y * info.height) * info.width + Math.floor(x * info.width)) * 4 + 3] < 20 };
};

it('draws the food and leaves out what is around it', async () => {
  const { width, height, clearAt } = await clear(await sketch(await onWhite('<circle cx="600" cy="300" r="150" fill="#c33"/>')));
  expect(clearAt(0.5, 0.5)).toBe(false);
  for (const [x, y] of [[0.03, 0.03], [0.97, 0.03], [0.03, 0.97], [0.97, 0.97]]) expect(clearAt(x, y)).toBe(true);
  // Cut to the circle, so about as wide as it is tall.
  expect(Math.abs(width - height)).toBeLessThan(60);
}, 20_000);

it('draws the whole picture when nothing stands out', async () => {
  const { width, height, clearAt } = await clear(await sketch(await onWhite('')));
  expect(width).toBeGreaterThan(height * 1.3);
  expect(clearAt(0.5, 0.5)).toBe(false);
}, 20_000);
