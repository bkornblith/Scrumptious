import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { gather, isOpen, settle, type PhotoRecipe } from '@/lib/photos';
import { compare, parseReading, readPhoto, savePhotoRecipe, servesIn, timeIn, type Reading } from '@/lib/server/import/photos';
import { storeFor } from '@/lib/server/users';

const folder = path.join(tmpdir(), `photos-${process.pid}`);
const user = { id: 'someone', name: 'Someone', admin: false };
const ai = vi.fn();
const answer = (...recipes: object[]) => Response.json({ choices: [{ message: { content: JSON.stringify({ recipes }) } }] });
const photo = () => sharp({ create: { width: 30, height: 20, channels: 3, background: '#fff' } }).jpeg().toBuffer();

beforeEach(async () => {
  await rm(folder, { recursive: true, force: true });
  vi.stubEnv('DATA_DIR', folder);
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'token');
  vi.stubEnv('R2_ACCOUNT_ID', 'account');
  vi.stubGlobal('fetch', ai);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  ai.mockReset();
});
afterAll(() => rm(folder, { recursive: true, force: true }));

const pie: Reading = {
  title: 'Apple pie', serves: 'Serves 8', time: '1 hour',
  ingredients: ['Crust:', '1½ cups flour', '⅔ cup butter', '6 apples'],
  steps: ['Heat the oven to 375°F.', 'Bake for 45 minutes, then cool.'], notes: [],
};
const read = (recipe: Partial<PhotoRecipe> = {}): PhotoRecipe => ({ ...pie, doubts: [], checked: true, ...recipe });

it('takes recipes out of an answer', () => {
  const [found, ...rest] = parseReading('```json\n{"recipes":[{"title":" Apple  pie ","ingredients":["6 apples",null],"steps":["1. Peel. (over)","(over)"],"notes":["(over)"]},{"title":"Empty"},7]}\n```');
  expect(rest).toEqual([]);
  expect(found).toEqual({ title: 'Apple pie', serves: '', time: '', ingredients: ['6 apples'], steps: ['Peel.'], notes: [] });
  expect(() => parseReading('I see a pie')).toThrow();
});

it('asks about amounts that were read differently', () => {
  expect(compare([pie], [pie])).toEqual([read()]);
  const [found] = compare([pie], [{ ...pie, ingredients: ['1½ cups flour', '¾ cup butter', '6 apples'], steps: ['Heat the oven to 325°F.', pie.steps[1]] }]);
  expect(found.checked).toBe(true);
  expect(found.doubts).toEqual([
    { list: 'ingredients', at: 2, about: 'butter', ask: 'which', options: [{ label: '⅔ cup', line: '⅔ cup butter' }, { label: '¾ cup', line: '¾ cup butter' }] },
    { list: 'steps', at: 0, about: 'Heat the oven to …°F.', ask: 'which', options: [{ label: '375', line: 'Heat the oven to 375°F.' }, { label: '325', line: 'Heat the oven to 325°F.' }] },
  ]);
});

it('doesn’t ask about wording, or the same amount written differently', () => {
  const [found] = compare([pie], [{ ...pie, ingredients: ['Crust:', '1 1/2 cups flour', '2/3 cup butter', '6 apples'], steps: ['Heat oven to 375 F', pie.steps[1]] }]);
  expect(found.doubts).toEqual([]);
});

it('asks about a line that only one reading has', () => {
  const [found] = compare([pie], [{ ...pie, ingredients: [...pie.ingredients, '1 tsp cinnamon'] }]);
  expect(found.doubts).toMatchObject([{ at: 4, ask: 'there', about: '1 tsp cinnamon' }]);
  const without = settle(found, found.doubts[0], '');
  expect(without.ingredients[4]).toBe('');
  expect(isOpen(without)).toBe(false);
});

it('says when a recipe couldn’t be compared', () => {
  expect(compare([pie], [])[0].checked).toBe(false);
  expect(compare([pie], [{ ...pie, steps: ['Heat the oven.'] }])[0].checked).toBe(false);
});

it('joins a recipe that carries on in the next photo', () => {
  const doubt = { list: 'steps' as const, at: 0, about: '', ask: 'which' as const, options: [] };
  const back = read({ title: '', ingredients: [], steps: ['Serve.'], doubts: [doubt] });
  const [joined, soup] = gather([{ photo: 0, recipes: [read()] }, { photo: 1, recipes: [back, read({ title: 'Soup' })] }]);
  expect(joined).toMatchObject({ photos: [0, 1], recipe: { title: 'Apple pie', steps: [...pie.steps, 'Serve.'], doubts: [{ at: 2 }] } });
  expect(joined.pieces?.map((p) => p.recipe.steps.length)).toEqual([2, 1]);
  expect(soup.recipe.title).toBe('Soup');
  // The photo between them couldn't be read, so they may not belong together.
  expect(gather([{ photo: 0, recipes: [read()] }, { photo: 2, recipes: [back] }])).toHaveLength(2);
});

it('reads servings and times', () => {
  expect(['Serves 4', 'Serves 4 to 6', 'Makes 2 dozen cookies', 'Makes 2 cups', 'Makes ¾ cup', ''].map(servesIn)).toEqual([4, 4, 24, 0, 0, 0]);
  expect(['35 minutes', 'Prep 10 minutes, cook 1 hour', 'Prep: 10 min. Total: 45 min', ''].map(timeIn)).toEqual([35, 70, 45, 0]);
});

it('has two models read a photo, and manages with one', async () => {
  ai.mockResolvedValueOnce(answer(pie)).mockResolvedValueOnce(answer({ ...pie, serves: 'Serves 6' }));
  expect((await readPhoto(await photo()))[0].doubts).toMatchObject([{ list: 'serves' }]);
  const models = ai.mock.calls.map(([, init]) => JSON.parse(init.body).model);
  expect(new Set(models).size).toBe(2);
  ai.mockResolvedValueOnce(new Response('no', { status: 500 })).mockResolvedValueOnce(answer(pie));
  expect(await readPhoto(await photo())).toEqual([read({ checked: false })]);
});

it('says when the free allowance is used up', async () => {
  ai.mockImplementation(async () => new Response('', { status: 429 }));
  await expect(readPhoto(await photo())).rejects.toThrow('daily limit');
  ai.mockImplementation(async () => answer());
  for (let i = 1; i < 40; i += 1) expect(await readPhoto(await photo())).toEqual([]);
  ai.mockClear();
  await expect(readPhoto(await photo())).rejects.toThrow('daily limit');
  await expect(readPhoto(new Uint8Array([1, 2]))).rejects.toThrow('isn’t a photo');
  expect(ai).not.toHaveBeenCalled();
});

it('saves an approved recipe', async () => {
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
  const store = storeFor(user);
  const saved = await savePhotoRecipe(store, read({ ingredients: [...pie.ingredients, ''], notes: ['Store in the fridge for up to 3 days.'] }));
  expect(saved).toMatchObject({ title: 'Apple pie', serves: 8, minutes: 60 });
  expect(saved.steps.length).toBeGreaterThan(0);
  await expect(savePhotoRecipe(store, read({ title: '' }))).rejects.toThrow('name');
  await expect(savePhotoRecipe(store, 7)).rejects.toThrow('nothing');
});
