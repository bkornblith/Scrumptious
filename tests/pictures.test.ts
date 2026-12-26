import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { importRecipe } from '@/lib/server/import';
import { RecipeBook } from '@/lib/server/recipes';
import { FileStorage } from '@/lib/server/storage';

let site: Server;
let folder: string;
let address: string;
/** Lets the site's pictures through. */
let release = () => {};
let held: Promise<void>;
const hold = () => { held = new Promise((done) => { release = done; }); };

beforeAll(async () => {
  vi.stubEnv('IMPORT_ALLOW_PRIVATE', 'yes');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  folder = await mkdtemp(path.join(tmpdir(), 'scrumptious-'));
  const photo = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#c43' } }).jpeg().toBuffer();
  site = createServer(async (req, res) => {
    if (req.url!.endsWith('.jpg')) {
      await held;
      return req.url === '/gone.jpg' ? res.writeHead(404).end() : res.end(photo);
    }
    const step = (text: string, image: string) => ({ '@type': 'HowToStep', text, image });
    const data = { '@type': 'Recipe', name: 'Pie', image: '/pie.jpg', recipeIngredient: ['1 egg'], recipeInstructions: [step('Beat the egg.', '/gone.jpg'), step('Bake the pie.', '/bake.jpg')] };
    res.end(`<script type="application/ld+json">${JSON.stringify(data)}</script>`);
  });
  await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
  address = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
afterAll(async () => {
  site.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(folder, { recursive: true });
});

it('saves an imported recipe before its pictures, and keeps what changed meanwhile', async () => {
  const store = new FileStorage(folder);
  const book = new RecipeBook(store);
  const has = async (name: string) => (await store.get(`pictures/${name}`)) !== null;

  hold();
  const { recipe, pictures } = await importRecipe(store, `${address}/pie`, () => {});
  const [gone, bake] = recipe.steps.map((s) => s.picture);
  expect([recipe.picture, gone, bake].every(Boolean)).toBe(true);
  expect(await has(recipe.picture)).toBe(false);
  // Renamed, and the picture of the second step taken out, before any of them arrived.
  await book.save({ ...recipe, title: 'Better pie', steps: recipe.steps.map((s, i) => (i === 1 ? { ...s, picture: '' } : s)) }, recipe.id);
  release();
  const after = await pictures;
  expect(after).toMatchObject({ title: 'Better pie', picture: recipe.picture, steps: [{ picture: '' }, { picture: '' }] });
  expect(await book.get(recipe.id)).toEqual(after);
  expect((await book.list()).map((r) => r.version)).toEqual([after!.version]);
  expect(await Promise.all([recipe.picture, gone, bake].map(has))).toEqual([true, false, false]);
  await book.remove(recipe.id);

  hold();
  const deleted = await importRecipe(store, `${address}/pie`, () => {});
  await book.remove(deleted.recipe.id);
  release();
  expect(await deleted.pictures).toBeNull();
  expect(await store.list('pictures/')).toEqual([]);
  expect(await book.list()).toEqual([]);
});
