import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { sessionToken, signIn, userFor } from '@/lib/server/auth';
import { cleanRecipe } from '@/lib/recipe';
import { RecipeBook } from '@/lib/server/recipes';
import { storage } from '@/lib/server/storage';
import { ADMIN, addUser, listUsers, removeUser, setPassword, storeFor } from '@/lib/server/users';

let folder: string;
beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'scrumptious-'));
  process.env.DATA_DIR = folder;
  process.env.APP_PASSWORD = 'from vercel';
});
afterAll(() => rm(folder, { recursive: true }));

it('keeps the admin’s recipes where they were and everyone else’s apart', async () => {
  await storage().put('recipes/old-recipe.json', JSON.stringify({ ...cleanRecipe({ title: 'Old' }), id: 'old-recipe' }), 'application/json');
  const anna = await addUser('  Anna ', 'long enough');
  const book = new RecipeBook(storeFor(anna));
  await book.save(cleanRecipe({ title: 'Hers', picture: 'aaaaaaaa.webp' }));
  await storeFor(anna).put('pictures/aaaaaaaa.webp', 'x', 'image/webp');
  expect((await listUsers()).map((u) => [u.name, u.recipes])).toEqual([['Ben', 1], ['Anna', 1]]);
  await removeUser(anna.id);
  expect(await storeFor(anna).list('recipes/')).toEqual([]);
  expect(await storeFor(anna).list('pictures/')).toEqual([]);
  expect((await new RecipeBook(storeFor(ADMIN)).list()).map((r) => r.title)).toEqual(['Old']);
  await expect(removeUser(anna.id)).rejects.toThrow('isn’t here');
});

it('ties a session to one user and their password', async () => {
  expect(await signIn('ben', 'from vercel')).toEqual(ADMIN);
  expect(await userFor(await sessionToken(ADMIN))).toEqual(ADMIN);
  const [bo, cy] = await Promise.all([addUser('Bo', 'long enough'), addUser('Cy', 'long enough')]);
  const user = (await signIn('bo', 'long enough'))!;
  const token = await sessionToken(user);
  expect(await userFor(token)).toEqual({ id: bo.id, name: 'Bo', admin: false });
  expect(await userFor(token.replace(bo.id, cy.id))).toBeNull();
  expect(await userFor(token.replace(bo.id, 'admin'))).toBeNull();
  for (const bad of [undefined, '', '.', `${bo.id}.`, 'admin.x']) expect(await userFor(bad)).toBeNull();
  await setPassword(bo.id, 'something else');
  expect(await userFor(token)).toBeNull();
  expect(await signIn('Bo', 'long enough')).toBeNull();
  await expect(addUser('bO', 'long enough')).rejects.toThrow('already');
  expect(await storage().get('users.json').then((f) => new TextDecoder().decode(f!.body))).not.toContain('something else');
});
