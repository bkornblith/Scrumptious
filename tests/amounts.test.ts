import { describe, expect, it } from 'vitest';
import { forServings, ingredientsByStep, ingredientsIn } from '@/lib/amounts';
import { ingredientLine, splitIngredient } from '@/lib/ingredient';
import type { Measurements } from '@/lib/types';

const shown = (line: string, to: Measurements, scale = 1) => {
  const { amount, name } = forServings(splitIngredient(line), scale, to);
  return `${amount} ${name}`.trim();
};

describe('forServings', () => {
  it.each([
    ['1 1/2 cups rice', '1½ cups rice', '280 g rice'],
    ['1/3 cup milk', '⅓ cup milk', '80 ml milk'],
    ['2 tbsp soy sauce', '2 tbsp soy sauce', '2 tbsp soy sauce'],
    ['200 g flour', '1⅔ cups flour', '200 g flour'],
    ['62 g flour', '½ cup flour', '62 g flour'],
    ['115 g butter, softened', '4 oz butter, softened', '115 g butter, softened'],
    ['500 g butter', '17½ oz butter', '500 g butter'],
    ['14 g butter', '1 tbsp butter', '14 g butter'],
    ['1/2 cup butter', '½ cup butter', '115 g butter'],
    ['225 g cream cheese', '8 oz cream cheese', '225 g cream cheese'],
    ['125 g peanut butter', '½ cup peanut butter', '125 g peanut butter'],
    ['5 g fine salt', '¾ tsp fine salt', '5 g fine salt'],
    ['250 ml chicken stock', '1 cup chicken stock', '250 ml chicken stock'],
    ['300 g jackfruit', '~2 cups jackfruit', '300 g jackfruit'],
    ['500 g beef mince', '1⅛ lb beef mince', '500 g beef mince'],
    ['200 g spaghetti', '½ lb spaghetti', '200 g spaghetti'],
    ['8 oz salmon', '½ lb salmon', '225 g salmon'],
    ['200 g salmon (7 oz)', '⅜ lb salmon', '200 g salmon'],
    ['6-8 oz penne pasta', '⅜–½ lb penne pasta', '170–225 g penne pasta'],
    ['1 oz prosciutto', '0.06 lb prosciutto', '28 g prosciutto'],
    ['4 salmon fillets (6 oz each)', '4 salmon fillets (⅜ lb each)', '4 salmon fillets (170 g each)'],
    ['1 (5 oz) can tuna', '1 can tuna (5 oz)', '1 can tuna (140 g)'],
    ['8 oz mushrooms', '½ lb mushrooms', '225 g mushrooms'],
    ['1 oz parmesan', '¼ cup parmesan', '28 g parmesan'],
    ['8 oz milk', '1 cup milk', '225 g milk'],
    ['4 oz butter', '4 oz butter', '115 g butter'],
    ['115 g dark chocolate', '4 oz dark chocolate', '115 g dark chocolate'],
    ['170 g chocolate chips', '1 cup chocolate chips', '170 g chocolate chips'],
    ['125 g pastry flour', '1 cup pastry flour', '125 g pastry flour'],
    ['50 g pasta water', '¼ cup pasta water', '50 g pasta water'],
    ['10 g chicken powder', '1½ tbsp chicken powder', '10 g chicken powder'],
    ['100 g peanut oil', '½ cup peanut oil', '100 g peanut oil'],
    ['1.4 lb chicken thighs', '1.4 lb chicken thighs', '635 g chicken thighs'],
    ['3 lb potatoes', '3 lb potatoes', '1.36 kg potatoes'],
    ['3 garlic cloves', '3 garlic cloves', '3 garlic cloves'],
    ['a pinch of salt', 'pinch salt', 'pinch salt'],
    ['Salt and pepper', 'Salt and pepper', 'Salt and pepper'],
    ['1 cup (140 g) flour, sifted', '1 cup flour, sifted', '140 g flour, sifted'],
    ['140 g (1 cup) flour', '1 cup flour', '140 g flour'],
    ['2 x 400g tins tomatoes', '2 tins tomatoes (14 oz)', '2 tins tomatoes (400g)'],
    ['1 (14-ounce) can chickpeas', '1 can chickpeas (14-ounce)', '1 can chickpeas (395 g)'],
    ['1 cup plus 2 tbsp sugar', '1 cup sugar (plus 2 tbsp)', '200 g sugar (plus 2 tbsp)'],
  ])('shows %s', (line, american, international) => {
    expect([shown(line, 'american'), shown(line, 'international')]).toEqual([american, international]);
  });
  it.each([
    ['1 1/2 cups rice', 2, '3 cups rice'],
    ['1 egg', 0.5, '½ egg'],
    ['1/4 cup oil', 0.5, '⅛ cup oil'],
    ['2-3 carrots', 2, '4–6 carrots'],
    ['1 clove garlic', 2, '2 cloves garlic'],
    ['1 cup (125 g) flour', 2, '2 cups flour'],
    ['1 cup plus 2 tbsp sugar', 2, '2 cups sugar (plus 4 tbsp)'],
    ['1 can (14 oz) tomatoes', 2, '2 cans (14 oz) tomatoes'],
    ['1 (14 oz) can tomatoes', 2, '2 cans tomatoes (14 oz)'],
    ['a pinch of salt', 2, 'pinch salt'],
  ])('scales %s by %s', (line, scale, expected) => {
    expect(shown(line, 'american', scale)).toBe(expected);
  });
  it('scales metric amounts to round numbers', () => {
    expect(shown('125 g flour', 'international', 1.5)).toBe('190 g flour');
    expect(shown('1.5 kg potatoes', 'international', 2)).toBe('3 kg potatoes');
  });
});

it('finds the ingredients a step uses', () => {
  const list = ['coconut oil', 'coconut milk', 'onion, diced', 'garlic cloves', 'tomatoes'].map((name) => ({ name }));
  expect(ingredientsIn('Fry the onion and garlic in the coconut oil.', list).map((i) => i.name)).toEqual(['coconut oil', 'onion, diced', 'garlic cloves']);
});

describe('ingredientsByStep', () => {
  const list = [{ name: 'Water' }, { name: 'Light soy sauce (to taste)' }, { name: 'Beef' }, { name: 'butter, melted' }, { name: 'Salt' }];
  const names = (steps: string[], scaled = false) => ingredientsByStep(steps, list, scaled).map((found) => found.map((i) => i.name.split(/[ ,]/)[0]));
  it('never shows a total beside a step that takes only part of it', () => {
    expect(names(['Slice the beef.', 'Add 1 tbsp water, 1 tsp light soy sauce.', 'Add 1 more tbsp water to the beef.'])).toEqual([['Beef'], [], []]);
    expect(names(['Brush with half the butter.', 'Pour over the butter.'])).toEqual([[], []]);
  });
  it('shows the new amount when the servings have changed', () => {
    expect(names(['Add 1 tsp light soy sauce.'], true)).toEqual([['Light']]);
  });
  it('isn’t fooled by a time', () => {
    expect(names(['Rest 10 minutes then add salt.'])).toEqual([['Salt']]);
  });
});

describe('ingredientsByStep with sections', () => {
  const list = [
    { name: 'graham cracker crumbs', section: 'Crust' }, { name: 'granulated sugar', section: 'Crust', amount: '2 tbsp' }, { name: 'unsalted butter, melted', section: 'Crust' },
    { name: 'cream cheese, softened', section: 'Filling' }, { name: 'granulated sugar', section: 'Filling', amount: '½ cup' }, { name: 'eggs', section: 'Filling' },
  ];
  const at = (steps: string[]) => ingredientsByStep(steps, list, false).map((found) => found.map((i) => list.indexOf(i)));
  it('takes an ingredient from the section the step is working on', () => {
    expect(at(['Line a muffin pan.', 'Make the crust: Combine all of the crust ingredients.', 'Bake the crusts for 6 minutes.', 'Make the filling: Beat the cream cheese until smooth.', 'Add the sugar.', 'Beat in the eggs.', 'Spoon the filling onto the crusts.']))
      .toEqual([[], [0, 1, 2], [], [3], [4], [5], []]);
  });
  it('goes by the other ingredients when the section isn’t named', () => {
    expect(at(['Mix the crumbs, sugar and butter.', 'Beat the cream cheese and sugar.'])).toEqual([[0, 1, 2], [3, 4]]);
  });
  it('says nothing when either could be meant', () => {
    expect(at(['Measure the sugar.'])).toEqual([[]]);
  });
});

it('writes an ingredient as a line that reads back the same', () => {
  for (const line of ['1½ cups basmati rice', '2–3 cloves garlic, minced', '1 onion, diced', '2 cans tomatoes (400 g)', '1 cup flour (125 g), sifted', 'salt', '0.7 kg beef']) {
    const read = splitIngredient(line);
    expect(ingredientLine(read)).toBe(line);
    expect(splitIngredient(ingredientLine(read))).toEqual(read);
  }
});
