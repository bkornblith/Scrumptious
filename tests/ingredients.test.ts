import { afterEach, expect, it, vi } from 'vitest';
import { forServings } from '@/lib/amounts';
import { groceryLines, itemFor } from '@/lib/groceries';
import { ingredientLine, readIngredient, splitIngredient, tidyIngredient } from '@/lib/ingredient';
import { cleanRecipe } from '@/lib/recipe';
import { askRemarks, tidyIngredients } from '@/lib/server/import/ingredients';
import type { Recipe } from '@/lib/types';

const tidy = (line: string) => {
  const { name, prep } = tidyIngredient(splitIngredient(line)).ingredient;
  return prep ? [name, prep] : [name];
};
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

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

it('asks the AI only about remarks the rules don’t know', async () => {
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'x');
  vi.stubEnv('R2_ACCOUNT_ID', 'x');
  const lines = ['1 onion, diced', '3 potatoes (a little larger than a walnut)', '1 cup cream (in soft peaks)'].map(splitIngredient);
  let answer = '1 drop\n2 prep';
  const ai = vi.fn(async (_: string, init: RequestInit) => {
    expect(JSON.parse(init.body as string).messages[1].content).toMatch(/^1\. potatoes \| a little larger than a walnut\n2\. cream \| in soft peaks\n\n/);
    return Response.json({ choices: [{ message: { content: answer } }] });
  });
  vi.stubGlobal('fetch', ai);
  const { ingredients, original } = await tidyIngredients(lines, askRemarks);
  expect(ingredients.map((i) => i.prep)).toEqual(['diced', undefined, 'in soft peaks']);
  expect(original).toEqual(['Ingredient: 3 potatoes (a little larger than a walnut)']);

  // Without an answer that can be trusted, all of them are kept.
  answer = '1 drop\n7 drop';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect((await tidyIngredients(lines, askRemarks)).ingredients[1].prep).toBe('a little larger than a walnut');
  ai.mockClear();
  await tidyIngredients(lines.slice(0, 1), askRemarks);
  expect(ai).not.toHaveBeenCalled();
});
