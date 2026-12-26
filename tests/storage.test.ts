import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeR2 } from '../e2e/fake-r2.mjs';
import { cleanRecipe } from '@/lib/recipe';
import { RecipeBook } from '@/lib/server/recipes';
import { FileStorage, R2Storage, type Storage } from '@/lib/server/storage';

const recipe = (title: string) => cleanRecipe({ title, ingredients: [{ amount: 1, unit: '', name: 'egg' }], steps: [{ key: 1, text: 'Cook.' }] });
let server: Server;
let folder: string;
let r2: Storage;

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'scrumptious-'));
  server = fakeR2();
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  r2 = new R2Storage({ endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bucket: 'b', accessKeyId: 'id', secretAccessKey: 'secret' });
});
afterAll(async () => {
  server.close();
  await rm(folder, { recursive: true });
});

describe.each([['R2', () => r2], ['files', () => new FileStorage(folder)]])('recipes in %s', (_, make) => {
  it('saves, changes, lists and removes', async () => {
    const book = new RecipeBook(make());
    expect(await book.list()).toEqual([]);
    const a = await book.save(recipe('Omelette'));
    expect(await book.get(a.id)).toEqual(a);
    const better = await book.save(recipe('Better omelette'), a.id);
    // The list says which version is the latest, so that devices know when their copy is old.
    expect(better.version).not.toBe(a.version);
    expect((await book.list()).map((r) => [r.title, r.version])).toEqual([['Better omelette', better.version]]);
    expect(await book.some([a.id, 'not-here'])).toEqual([better]);
    await book.remove(a.id);
    expect(await book.list()).toEqual([]);
    await expect(book.get(a.id)).rejects.toThrow('isn’t here');
    await expect(book.get('../../index')).rejects.toThrow('isn’t here');
  });
  it('reads recipes saved when amounts were text', async () => {
    const store = make();
    const old = { ...recipe('Old'), id: 'old-recipe', ingredients: [{ amount: '1 1/2 cups', name: 'flour, sifted' }, { amount: 'a pinch', name: 'salt' }, { amount: '', name: 'Pepper to taste' }] };
    await store.put('recipes/old-recipe.json', JSON.stringify(old), 'application/json');
    const book = new RecipeBook(store);
    const read = await book.get('old-recipe');
    expect(read.ingredients).toEqual([{ amount: 1.5, unit: 'cup', name: 'flour, sifted' }, { amount: null, unit: 'pinch', name: 'salt' }, { amount: null, unit: '', name: 'Pepper to taste' }]);
    const { version } = await book.save(cleanRecipe(read), read.id);
    expect(await book.get('old-recipe')).toEqual({ ...read, version });
    await book.remove(read.id);
  });
  it('reads recipes saved before there were notes', async () => {
    const store = make();
    const { notes, ...old } = { ...recipe('Older'), id: 'older-recipe' };
    await store.put('recipes/older-recipe.json', JSON.stringify(old), 'application/json');
    const book = new RecipeBook(store);
    expect(await book.get('older-recipe')).toEqual({ ...old, notes: [] });
    await book.remove('older-recipe');
  });
  it('deletes pictures that are no longer used', async () => {
    const store = make();
    const book = new RecipeBook(store);
    const [a, b] = ['aaaaaaaa.webp', 'bbbbbbbb.webp'];
    for (const name of [a, b]) await store.put(`pictures/${name}`, 'x', 'image/webp');
    const exists = async () => Promise.all([a, b].map(async (name) => (await store.get(`pictures/${name}`)) !== null));
    const saved = await book.save(cleanRecipe({ title: 'X', picture: a, steps: [{ key: 1, text: 'Go.', picture: b }] }));
    await book.save({ ...saved, picture: '' }, saved.id);
    expect(await exists()).toEqual([false, true]);
    await book.remove(saved.id);
    expect(await exists()).toEqual([false, false]);
  });
  it('keeps every recipe when several are saved at once', async () => {
    const store = make();
    const book = new RecipeBook(store);
    const saved = await Promise.all(['A', 'B', 'C', 'D', 'E'].map((t) => book.save(recipe(t))));
    expect((await book.list()).map((r) => r.title).sort()).toEqual(['A', 'B', 'C', 'D', 'E']);
    await store.delete('index.json');
    expect(await book.list()).toHaveLength(saved.length);
  });
});

it('explains a key that R2 refuses', async () => {
  const denied = createServer((_, res) => res.writeHead(403).end('<Code>AccessDenied</Code>'));
  await new Promise<void>((done) => denied.listen(0, '127.0.0.1', done));
  const store = new R2Storage({ endpoint: `http://127.0.0.1:${(denied.address() as AddressInfo).port}`, bucket: 'b', accessKeyId: 'id', secretAccessKey: 'no' });
  await expect(new RecipeBook(store).list()).rejects.toThrow('refused the app’s key');
  denied.close();
});

it('cleans what it is sent', () => {
  expect(() => cleanRecipe({ title: ' ' })).toThrow('name');
  const r = cleanRecipe({ title: 'X', link: 'javascript:alert(1)', picture: '../secret', serves: 'lots', steps: [{ key: 1, text: 'a' }, { key: 1, text: 'b', starts: 99 }, null] });
  expect(r).toMatchObject({ link: '', picture: '', serves: 1, category: 'Uncategorized' });
  expect(r.steps.map((s) => [s.key, s.starts])).toEqual([[1, 'after'], [2, 'after']]);
});

it('keeps only well-formed notes, each after a step that exists', () => {
  const { notes } = cleanRecipe({
    title: 'X',
    steps: [{ key: 4, text: 'Bake.' }, { key: 5, text: '' }],
    notes: [
      { kind: 'tip', text: ' Hot! ', after: 4 },
      { kind: 'storage', text: '5 days', after: 5 },
      { kind: 'tip', text: ' ' },
      { kind: 'other', text: 'x' },
      'x',
    ],
  });
  expect(notes).toEqual([{ kind: 'tip', text: 'Hot!', after: 4 }, { kind: 'storage', text: '5 days', after: null }]);
});

it('doesn’t count serving as a step, in saved recipes too', async () => {
  const step = (key: number, text: string, more = {}) => ({ key, text, minutes: 0, handsOff: false, starts: 'after', picture: '', ...more });
  const store = new FileStorage(folder);
  const old = {
    id: 'serve-recipe', title: 'X', category: '', serves: 1, minutes: 0, source: '', link: '', picture: '', ingredients: [],
    steps: [step(1, 'Fry the beef.'), step(2, 'Serve with lime.'), step(3, 'Serve', { picture: 'cccccccc.webp' }), step(4, 'Enjoy!')],
  };
  await store.put('recipes/serve-recipe.json', JSON.stringify(old), 'application/json');
  const read = await new RecipeBook(store).get('serve-recipe');
  expect(read.steps).toEqual([step(1, 'Fry the beef.', { picture: 'cccccccc.webp' })]);
  expect(read.notes).toEqual([{ kind: 'tip', text: 'Serve with lime.', after: 1 }]);
  expect(cleanRecipe({ ...old, notes: [] })).toMatchObject({ steps: read.steps, notes: read.notes });
});
