import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { cleanSettings, saveSettings } from '@/lib/server/settings';
import { cutOut, drawPictures } from '@/lib/server/sketch';
import { SKETCHES, storage } from '@/lib/server/storage';
import { storeFor } from '@/lib/server/users';

const folder = path.join(tmpdir(), `sketch-${process.pid}`);
const user = { id: 'someone', name: 'Someone', admin: false };
const image = (svg: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#fff"/>${svg}</svg>`));
const plate = '<circle cx="200" cy="150" r="80" fill="#fff" stroke="#322" stroke-width="8"/>';
const ai = vi.fn();

beforeEach(async () => {
  await rm(folder, { recursive: true, force: true });
  vi.stubEnv('DATA_DIR', folder);
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'token');
  vi.stubEnv('R2_ACCOUNT_ID', 'account');
  vi.stubGlobal('fetch', ai);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  ai.mockReset().mockImplementation(async () => Response.json({ result: { image: (await image(plate).jpeg().toBuffer()).toString('base64') } }));
  for (const name of ['a.webp', 'b.webp']) await storeFor(user).put(`pictures/${name}`, new Uint8Array(await image('').webp().toBuffer()), 'image/webp');
  await saveSettings(storeFor(user), cleanSettings({ theme: 'sketchbook' }));
});
afterAll(() => rm(folder, { recursive: true, force: true }));

const sketches = () => storeFor(user).list(SKETCHES);

it('clears the white around a drawing but not inside it', async () => {
  const { data, info } = await sharp(await cutOut(await image(plate).png().toBuffer())).raw().toBuffer({ resolveWithObject: true });
  expect(Math.abs(info.width - 168)).toBeLessThan(6);
  expect(data[3]).toBeLessThan(10);
  expect(data[(Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 4 + 3]).toBe(255);
});

it('draws every picture once', async () => {
  await drawPictures(user);
  expect((await sketches()).length).toBe(2);
  await drawPictures(user);
  expect(ai).toHaveBeenCalledTimes(2);
});

it('only draws for Sketchbook', async () => {
  await saveSettings(storeFor(user), cleanSettings({ theme: 'notebook' }));
  await drawPictures(user);
  expect(ai).not.toHaveBeenCalled();
});

it('stops when Cloudflare refuses, and tries again next time', async () => {
  ai.mockResolvedValueOnce(new Response('used up', { status: 429 }));
  await drawPictures(user);
  expect(ai).toHaveBeenCalledTimes(1);
  await drawPictures(user);
  expect((await sketches()).length).toBe(2);
});

it('leaves the rest of the free allowance for imports', async () => {
  const hoursAgo = (hours: number) => Date.now() - hours * 60 * 60 * 1000;
  await storage().put('sketch-times.json', JSON.stringify([hoursAgo(25), ...Array(29).fill(hoursAgo(20))]), 'application/json');
  await drawPictures(user);
  expect((await sketches()).length).toBe(1);
});
