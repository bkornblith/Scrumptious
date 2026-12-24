import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanRecipe, RecipeBook } from '@/lib/server/recipes';
import { FileStorage, R2Storage, type Storage } from '@/lib/server/storage';

/** Just enough of R2's S3 API: conditional writes, reads, deletes and paged lists. */
function fakeR2(objects: Map<string, { body: Buffer; type: string }>): Server {
  const etag = (body: Buffer) => `"${createHash('md5').update(body).digest('hex')}"`;
  return createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://r2');
    const key = url.pathname.split('/').slice(2).join('/');
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const found = objects.get(key);
    if (!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256')) return res.writeHead(403).end('<Code>AccessDenied</Code>');
    if (!key) {
      const keys = [...objects.keys()].filter((k) => k.startsWith(url.searchParams.get('prefix')!)).sort();
      const from = Number(url.searchParams.get('continuation-token') ?? 0);
      const more = from + 2 < keys.length ? `<NextContinuationToken>${from + 2}</NextContinuationToken>` : '';
      return res.end(`<R>${keys.slice(from, from + 2).map((k) => `<Key>${k}</Key>`).join('')}${more}</R>`);
    }
    if (req.method === 'PUT') {
      const match = req.headers['if-match'];
      if ((match && (!found || etag(found.body) !== match)) || (req.headers['if-none-match'] === '*' && found)) return res.writeHead(412).end();
      objects.set(key, { body: Buffer.concat(chunks), type: req.headers['content-type']! });
      return res.end();
    }
    if (req.method === 'DELETE') {
      objects.delete(key);
      return res.writeHead(204).end();
    }
    if (!found) return res.writeHead(404).end('<Code>NoSuchKey</Code>');
    res.writeHead(200, { etag: etag(found.body), 'content-type': found.type }).end(found.body);
  });
}

const recipe = (title: string) => cleanRecipe({ title, ingredients: [{ amount: '1', name: 'egg' }], steps: [{ key: 1, text: 'Cook.' }] });
let server: Server;
let folder: string;
let r2: Storage;

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'scrumptious-'));
  server = fakeR2(new Map());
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
  it('keeps every recipe when several are saved at once', async () => {
    const store = make();
    const book = new RecipeBook(store);
    const saved = await Promise.all(['A', 'B', 'C', 'D', 'E'].map((t) => book.save(recipe(t))));
    expect((await book.list()).map((r) => r.title).sort()).toEqual(['A', 'B', 'C', 'D', 'E']);
    await store.delete('index.json');
    expect(await book.list()).toHaveLength(saved.length);
  });
});

it('cleans what it is sent', () => {
  expect(() => cleanRecipe({ title: ' ' })).toThrow('name');
  const r = cleanRecipe({ title: 'X', link: 'javascript:alert(1)', picture: '../secret', serves: 'lots', steps: [{ key: 1, text: 'a' }, { key: 1, text: 'b', starts: 99 }, null] });
  expect(r).toMatchObject({ link: '', picture: '', serves: 1, category: 'Uncategorized' });
  expect(r.steps.map((s) => [s.key, s.starts])).toEqual([[1, 'after'], [2, 'after']]);
});
