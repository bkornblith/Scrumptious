import { afterEach, expect, it, vi } from 'vitest';
import { forServings } from '@/lib/amounts';
import { groceryLines, itemFor } from '@/lib/groceries';
import { ingredientLine, onlyIngredient, readIngredient, splitIngredient, tidyIngredient } from '@/lib/ingredient';
import { cleanRecipe } from '@/lib/recipe';
import { askNames, secondLook, tidyIngredients, type Answer } from '@/lib/server/import/ingredients';
import type { Ingredient, Recipe } from '@/lib/types';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const tidy = (line: string) => {
  const { name, prep } = tidyIngredient(splitIngredient(line)).ingredient;
  return prep ? [name, prep] : [name];
};
it.each([
  ['2/3 lb flank steak (, thin sliced)', 'flank steak', 'thin sliced'],
  ['1 large shallot (, minced)', 'large shallot', 'minced'],
  ['2 tbsp Sha Cha Sauce (aka Chinese barbeque sauce)', 'Sha Cha Sauce'],
  ['1 tsp light soy sauce (depending on salt content of Sha Cha Sauce)', 'light soy sauce'],
  ['1/4 cup finely chopped fresh parsley', 'fresh parsley', 'finely chopped'],
  ['1 cup chopped red onion (from 1 onion), divided', 'red onion', 'chopped, divided'],
  ['3 chiles, or to taste, cored, seeded, and finely chopped (see Note)', 'chiles', 'cored, seeded, and finely chopped'],
  ['2 eggs at room temperature', 'eggs', 'at room temperature'],
  ['Salt and pepper, to taste', 'Salt and pepper'],
  ['1 tbsp sunflower oil or other neutral oil', 'sunflower oil'],
  ['2 tsp. Diamond Crystal or 1 tsp. Morton kosher salt', 'Diamond Crystal kosher salt'],
  // Words that say what to buy stay.
  ['2 lemons or limes', 'lemons or limes'],
  ['Parsley, dill or chives', 'Parsley, dill or chives'],
  ['1 lb boneless, skinless chicken thighs, cut up', 'boneless, skinless chicken thighs', 'cut up'],
  ['1 cup sliced almonds', 'sliced almonds'],
  ['400 g chopped tomatoes', 'chopped tomatoes'],
  // So do the size of a can, the weight of a roast and the rest of an amount.
  ['2 (16-oz.) cans black beans, drained', 'black beans (16-oz.)', 'drained'],
  ['1 whole chuck roast, 3 to 4 pounds', 'whole chuck roast (3 to 4 pounds)'],
  ['2 cups (482g) water (plus 2 tablespoons)', 'water (plus 2 tablespoons)'],
  ['3 medium (230 g) red onions, peeled', 'medium red onions', 'peeled'],
])('tidies %s', (line, ...expected) => {
  expect(tidy(line)).toEqual(expected);
});

it('keeps every word someone types', () => {
  expect(readIngredient('2 tbsp chili oil (Annie’s, or to taste)')).toEqual({ amount: 2, unit: 'tbsp', name: 'chili oil', prep: 'Annie’s, or to taste' });
  expect(readIngredient('Milk of choice')).toMatchObject({ name: 'Milk of choice' });
  for (const line of ['1 onion, diced', '1 cup flour (125 g), sifted', '2 eggs']) expect(ingredientLine(readIngredient(line))).toBe(line);
  const typed = { title: 'X', ingredients: [readIngredient('Milk of choice')] };
  expect(cleanRecipe(cleanRecipe(typed)).ingredients[0].name).toBe('Milk of choice');
});

it('converts by how something is prepared', () => {
  const cups = (line: string) => forServings(readIngredient(line), 1, 'american');
  expect(cups('170 g chocolate, chopped')).toEqual({ amount: '1 cup', name: 'chocolate' });
  expect(cups('170 g chocolate').amount).toBe('6 oz');
});

it('keeps prep with the recipe, and off the grocery list', () => {
  const recipe = { ...cleanRecipe({ title: 'X', ingredients: [readIngredient('1 onion, diced'), readIngredient('2 tbsp butter, melted')] }), id: 'x' } as Recipe;
  expect(recipe.ingredients.map((i) => i.prep)).toEqual(['diced', 'melted']);
  const items = recipe.ingredients.map((_, n) => itemFor(recipe, n, 1));
  expect(JSON.stringify(items)).not.toMatch(/diced|melted/);
  expect(groceryLines(items, 'american').map((l) => `${l.name}: ${l.amount}`)).toEqual(['onion: 1', 'butter: 2 tbsp']);
});

it('shows only the ingredient, also in recipes saved with more in the name', () => {
  const saved = ['garlic, minced', 'flank steak (, thin sliced)', 'Sha Cha Sauce (aka Chinese barbeque sauce)'].map((name) => ({ amount: 1, unit: '', name }));
  expect(saved.map((i) => onlyIngredient(i).name)).toEqual(['garlic', 'flank steak', 'Sha Cha Sauce']);
  expect(onlyIngredient({ amount: 1, unit: '', name: 'shallot', prep: 'minced' }).name).toBe('shallot');
  const recipe = { id: 'x', serves: 1, ingredients: saved } as unknown as Recipe;
  expect(groceryLines(saved.map((_, n) => itemFor(recipe, n, 1)), 'american').map((l) => l.name).sort()).toEqual(['Sha Cha Sauce', 'flank steak', 'garlic']);
});

const none = async (lines: string[]): Promise<Answer[]> => lines.map(() => undefined);

it('keeps the full line of an import where something was left out', async () => {
  const { ingredients, original } = await tidyIngredients(['1 onion, diced', '2 tbsp Sha Cha Sauce (aka BBQ sauce)'].map(splitIngredient), none);
  expect(ingredients).toMatchObject([{ name: 'onion', prep: 'diced' }, { name: 'Sha Cha Sauce' }]);
  expect(original).toEqual(['Ingredient: 2 tbsp Sha Cha Sauce (aka BBQ sauce)']);
});

it.each<[string, string, string, Partial<Ingredient> | undefined]>([
  ['Two 14-ounce cans full-fat coconut milk', 'Two 14-ounce cans', 'full-fat coconut milk', { amount: 2, unit: 'can', name: 'full-fat coconut milk (14-ounce)' }],
  ['About 2 pounds Yukon Gold potatoes, scrubbed', 'About 2 pounds', 'Yukon Gold potatoes', { amount: 2, unit: 'lb', name: 'Yukon Gold potatoes' }],
  ['Half a red onion', 'Half', 'red onion', { amount: 0.5, unit: '', name: 'red onion' }],
  ['a couple of bay leaves', 'a couple of', 'bay leaves', { amount: 2, unit: '', name: 'bay leaves' }],
  ['A few sprigs of thyme', 'A few sprigs', 'thyme', { amount: null, unit: 'a few sprigs', name: 'thyme' }],
  ['One 2-inch piece of ginger', 'One 2-inch piece', 'ginger', { amount: 1, unit: '2-inch piece', name: 'ginger' }],
  ['2 cups water 75°F to 80°F (plus 2 tablespoons)', '2 cups', 'water', { amount: 2, unit: 'cup', name: 'water (plus 2 tablespoons)' }],
  // Nothing that the line doesn't say, in the order it says it.
  ['A few sprigs of thyme', '3 sprigs', 'thyme', undefined],
  ['A few sprigs of thyme', 'A few sprigs', 'fresh thyme', undefined],
  ['Half a red onion', 'Half', 'onion red', undefined],
  ['Half a red onion', 'Half', '-', undefined],
])('checks a second look at %s', (line, amount, name, expected) => {
  const seen = secondLook(splitIngredient(line), { amount, name });
  if (expected) expect(seen).toMatchObject(expected);
  else expect(seen).toBeUndefined();
});

it('asks the AI only about lines the rules can’t make out', async () => {
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'x');
  vi.stubEnv('R2_ACCOUNT_ID', 'x');
  const lines = ['1 onion, diced', 'Juice of 1 lemon', 'Salt and pepper', 'About 2 pounds potatoes', 'Half a lime'].map(splitIngredient);
  let answer = '1 | About 2 pounds | potatoes\n2 | Half | lime';
  const ai = vi.fn(async (_: string, init: RequestInit) => {
    expect(JSON.parse(init.body as string).messages[1].content).toMatch(/^1\. About 2 pounds potatoes\n2\. Half a lime\n\n/);
    return Response.json({ choices: [{ message: { content: answer } }] });
  });
  vi.stubGlobal('fetch', ai);
  const { ingredients, original } = await tidyIngredients(lines, askNames);
  expect(ingredients.map((i) => i.name)).toEqual(['onion', 'Juice of 1 lemon', 'Salt and pepper', 'potatoes', 'lime']);
  expect(original).toEqual(['Ingredient: About 2 pounds potatoes', 'Ingredient: Half a lime']);

  // An answer that lost count is thrown away, and the rules' own reading stays.
  answer = '1 | - | potatoes\n7 | - | lime';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect((await tidyIngredients(lines, askNames)).ingredients[3].name).toBe('About 2 pounds potatoes');
  ai.mockClear();
  await tidyIngredients(lines.slice(0, 3), askNames);
  expect(ai).not.toHaveBeenCalled();
});
