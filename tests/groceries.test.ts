import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aisleOf, changed, groceryLines, idsFor, isWater, itemFor, shopName } from '@/lib/groceries';
import { changeGroceries, cleanChange, readGroceries } from '@/lib/server/groceries';
import { FileStorage } from '@/lib/server/storage';
import type { Ingredient, Recipe } from '@/lib/types';

const recipe = (id: string, ingredients: Ingredient[], serves = 4) => ({ id, serves, ingredients }) as Recipe;
const i = (amount: number | null, unit: string, name: string, more = {}): Ingredient => ({ amount, unit, name, ...more });
const all = (r: Recipe, serves = r.serves) => r.ingredients.map((_, n) => itemFor(r, n, serves));
const shown = (items: ReturnType<typeof all>, to: 'american' | 'international' = 'american') => groceryLines(items, to).map((l) => `${l.name}: ${l.amount}`);

describe('what to buy', () => {
  it('adds up the same thing from several recipes', () => {
    const a = recipe('a', [i(1, '', 'onion, diced'), i(3, 'clove', 'garlic, minced'), i(2, 'tbsp', 'butter, melted'), i(1, 'cup', 'milk'), i(null, '', 'salt')]);
    const b = recipe('b', [i(2, '', 'Onions'), i(4, 'clove', 'garlic'), i(0.5, 'cup', 'butter'), i(0.5, 'cup', 'milk'), i(1, 'tsp', 'salt')]);
    expect(groceryLines([...all(a), ...all(b)], 'american')[0].recipes).toEqual(['a', 'b']);
    expect(shown([...all(a), ...all(b)])).toEqual(['onion: 3', 'garlic: 7 cloves', 'butter: ⅔ cup', 'milk: 1½ cups', 'salt: 1 tsp']);
  });

  it('keeps apart what can’t be added', () => {
    expect(shown([...all(recipe('a', [i(1, 'bunch', 'cilantro')])), ...all(recipe('b', [i(2, 'tbsp', 'cilantro, chopped')]))])).toEqual(['cilantro: 1 bunch + 2 tbsp']);
  });

  it('follows the servings and buys whole things, at the upper end of a range', () => {
    const r = recipe('a', [i(1, '', 'onion'), i(2, 'can', 'black beans, drained'), i(1, 'cup', 'rice'), i(2, '', 'carrots', { max: 3 })]);
    expect(shown(all(r, 5))).toEqual(['onion: 2', 'carrots: 4', 'black beans: 3 cans', 'rice: 1¼ cups']);
    expect(shown(all(r, 6)).at(-1)).toBe('rice: 1½ cups');
  });

  it('uses the chosen measurements', () => {
    expect(shown([...all(recipe('a', [i(1, 'cup', 'flour (120 g)')])), ...all(recipe('b', [i(100, 'g', 'flour')]))], 'international')).toEqual(['flour: 220 g']);
  });

  it('names what to look for in the shop', () => {
    expect(shopName('onion, finely diced')).toBe('onion');
    expect(shopName('boneless, skinless chicken thighs, cut up')).toBe('boneless, skinless chicken thighs');
    expect(shopName('chickpeas, drained and rinsed (15 oz)')).toBe('chickpeas (15 oz)');
    expect(shopName('tomatoes (ripe, red)')).toBe('tomatoes (ripe, red)');
    for (const name of ['water', 'cold water', 'Boiling water, plus more']) expect(isWater({ name }), name).toBe(true);
    for (const name of ['coconut water', 'watermelon']) expect(isWater({ name }), name).toBe(false);
  });

  it('knows the aisles', () => {
    const where: Record<string, string[]> = {
      Produce: ['yellow onion', 'red bell pepper', 'lemon juice', 'green beans', 'fresh ginger', 'butternut squash', 'garlic', 'eggplant', 'limes', 'fresh basil', 'potatoes', 'cherry tomatoes', 'jalapeño'],
      'Meat and fish': ['ground beef', 'boneless, skinless chicken thighs', 'salmon fillets', 'bacon'],
      'Dairy and eggs': ['large eggs', 'unsalted butter', 'buttermilk', 'heavy cream', 'grated parmesan', 'cream cheese'],
      Bread: ['corn tortillas', 'hamburger buns', 'sourdough bread'],
      Frozen: ['frozen peas', 'vanilla ice cream'],
      Pantry: ['chicken stock', 'butter beans', 'garlic powder', 'black pepper', 'coconut milk', 'all-purpose flour', 'basmati rice', 'olive oil', 'fish sauce', 'dried oregano', 'egg noodles', 'ground cumin', 'peanut butter', 'breadcrumbs', 'cornstarch', 'brown sugar', 'tomato paste', 'kosher salt', 'chickpeas', 'baking powder'],
      Other: ['paper towels', 'dish soap'],
    };
    for (const [aisle, names] of Object.entries(where)) for (const name of names) expect(aisleOf(name), name).toBe(aisle);
    expect(aisleOf('tomatoes', 'can')).toBe('Pantry');
  });
});

describe('the list', () => {
  let folder: string;
  beforeAll(async () => { folder = await mkdtemp(path.join(tmpdir(), 'scrumptious-')); });
  afterAll(() => rm(folder, { recursive: true }));

  it('tells apart an ingredient listed twice', () => {
    const r = recipe('a', [i(1, '', 'egg'), i(2, '', 'egg'), i(1, '', 'egg', { section: 'Glaze' })]);
    expect(new Set(idsFor(r)).size).toBe(3);
  });

  it('keeps something checked when its amount changes', () => {
    const r = recipe('a', [i(1, '', 'egg')]);
    const checked = changed(all(r), { done: { [idsFor(r)[0]]: true } });
    expect(changed(checked, { put: all(r, 8) })).toMatchObject([{ scale: 2, done: true }]);
    // Something another phone has cleared doesn't come back by being checked.
    expect(changed([], { done: { [idsFor(r)[0]]: true } })).toEqual([]);
  });

  it('saves changes from two phones at once', async () => {
    const store = new FileStorage(folder);
    expect(await readGroceries(store)).toEqual([]);
    const names = ['milk', 'eggs', 'paper towels'];
    await Promise.all(names.map((name) => changeGroceries(store, cleanChange({ put: [{ id: name, name }] }))));
    expect((await readGroceries(store)).map((x) => x.name).sort()).toEqual([...names].sort());
    await changeGroceries(store, cleanChange({ remove: ['milk'], done: { eggs: true } }));
    expect((await readGroceries(store)).map((x) => [x.name, x.done]).sort()).toEqual([['eggs', true], ['paper towels', false]]);
  });

  it('ignores what isn’t an item', () => {
    expect(cleanChange({ put: [null, 3, { id: 'a' }, { name: 'b' }, { id: 'c', name: ' rice ', amount: 'x', scale: -1 }], remove: [{}], done: [] }))
      .toEqual({ put: [{ id: 'c', amount: null, unit: '', name: 'rice', scale: 1, done: false }], remove: [], done: {} });
    expect(cleanChange(null)).toEqual({ put: [], remove: [], done: {} });
  });
});
