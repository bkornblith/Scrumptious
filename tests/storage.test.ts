import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fakeR2 } from '../e2e/fake-r2.mjs';
import { cleanRecipe, RecipeBook } from '@/lib/server/recipes';
import { FileStorage, R2Storage, type Storage } from '@/lib/server/storage';

const recipe = (title: string) => cleanRecipe({ title, ingredients: [{ amount: '1', name: 'egg' }], steps: [{ key: 1, text: 'Cook.' }] });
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
    await book.save(recipe('Better omelette'), a.id);
    expect((await book.list()).map((r) => r.title)).toEqual(['Better omelette']);
    await book.remove(a.id);
    expect(await book.list()).toEqual([]);
    await expect(book.get(a.id)).rejects.toThrow('isn’t here');
    await expect(book.get('../../index')).rejects.toThrow('isn’t here');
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
