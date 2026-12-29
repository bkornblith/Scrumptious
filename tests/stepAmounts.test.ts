import { describe, expect, it } from 'vitest';
import { onlyIngredient, splitIngredient } from '@/lib/ingredient';
import { stepAmounts } from '@/lib/stepAmounts';
import type { Measurements } from '@/lib/types';

const run = (lines: string[], steps: string[], scale = 1, to: Measurements = 'american') => stepAmounts(steps, lines.map((l) => onlyIngredient(splitIngredient(l))), scale, to);
const below = (lines: string[], steps: string[], scale = 1) => run(lines, steps, scale).map((s) => s.amounts);
const texts = (lines: string[], steps: string[], scale = 1, to: Measurements = 'american') => run(lines, steps, scale, to).map((s) => s.text);

describe('the amounts below a step', () => {
  it('has those the sentence leaves out, and no others', () => {
    expect(below(['2 cups flour', '1 tsp salt', '3 eggs'], ['Whisk 2 cups flour with the salt.', 'Beat in the eggs.'])).toEqual([['1 tsp salt'], ['3 eggs']]);
  });
  it('has them at every step that uses something', () => {
    expect(below(['1 onion', '2 cloves garlic'], ['Chop the onion and garlic.', 'Fry the onion.', 'Add the garlic.'])).toEqual([['1 onion', '2 cloves garlic'], ['1 onion'], ['2 cloves garlic']]);
  });
  it('says when an amount is for several steps together', () => {
    expect(below(['1 tsp salt'], ['Add salt.', 'Season with the salt.'])).toEqual([['1 tsp salt in all'], ['1 tsp salt in all']]);
  });
  it('works out shares and what remains', () => {
    expect(below(['4 tbsp butter'], ['Brush with half the butter.', 'Pour over the remaining butter.'])).toEqual([['2 tbsp butter'], ['2 tbsp butter']]);
    expect(below(['1 cup sugar'], ['Beat in 1/4 cup sugar.', 'Add the rest of the sugar.'], 2)).toEqual([[], ['1½ cups sugar']]);
    expect(below(['3 tbsp oil'], ['Heat 1 tablespoon of the oil.', 'Add the remaining 2 tablespoons oil.'])).toEqual([[], []]);
  });
  it.each([
    ['Add a tablespoon of oil.'], ['Add the oil (1 tbsp).'], ['Heat 1 tbsp olive oil.'], ['Heat 1 tbsp (15 ml) of the oil.'],
  ])('sees the amount in "%s"', (step) => expect(below(['1 tbsp olive oil'], [step])).toEqual([[]]));
  it.each([
    ['Rest 10 minutes then add oil.'], ['Cook for 5 minutes with the oil.'], ['Heat to 350°F, then add the oil.'], ['Add oil 1 tsp at a time.'], ['Cut into 4 pieces, then add the oil.'],
  ])('isn’t fooled by the number in "%s"', (step) => expect(below(['1 tbsp olive oil'], [step])).toEqual([['1 tbsp olive oil']]));
  it.each([
    ['Butter a baking dish.'], ['Spread the butter and honey mixture.'], ['Add the peanut butter.'], ['Do not add the butter.'],
  ])('knows "%s" doesn’t use the butter', (step) => expect(below(['4 oz butter'], [step])).toEqual([[]]));
  it('leaves out what is already in', () => {
    expect(below(['1 cup oats'], ['Add the oats.', 'Stir until the oats are coated.'])).toEqual([['1 cup oats'], []]);
  });
  it('knows the short names steps use', () => {
    expect(below(['1 lb boneless, skinless chicken thighs', '1 cup parmesan cheese', '2 cups chicken stock'], ['Brown the chicken.', 'Top with parmesan.'])).toEqual([['1 lb boneless, skinless chicken thighs'], ['1 cup parmesan cheese']]);
    expect(below(['2 tbsp soy sauce'], ['Simmer the sauce.'])).toEqual([[]]);
    expect(below(['1 red bell pepper', '1 tsp black pepper'], ['Slice the pepper.', 'Season with salt and pepper.'])[1]).toEqual(['1 tsp black pepper']);
    expect(below(['1 cup coconut milk', '1 cup milk'], ['Pour in the coconut milk.'])).toEqual([['1 cup coconut milk']]);
  });
  it('says nothing for an ingredient without an amount', () => {
    expect(below(['Salt'], ['Season with salt.'])).toEqual([[]]);
  });
  it('lists the ingredients a step only counts or calls all of them', () => {
    const list = ['1 cup oil', '2 tbsp vinegar', '1 tbsp honey', '1 onion'];
    expect(below(list, ['Combine the first 3 ingredients.', 'Add the remaining ingredients.'])).toEqual([['1 cup oil', '2 tbsp vinegar', '1 tbsp honey'], ['1 onion']]);
    expect(below(list, ['Mix all the ingredients.'])[0]).toHaveLength(4);
    expect(below(list, ['Stir until all the ingredients are combined.'])).toEqual([[]]);
  });
  it('takes the right one when something is listed more than once', () => {
    expect(below(['2 cups flour', '2 tsp salt', '1 cup cornstarch', '1 tsp salt'], ['Mix the flour and salt.', 'Whisk the cornstarch and salt.'])).toEqual([['2 cups flour', '2 tsp salt'], ['1 cup cornstarch', '1 tsp salt']]);
  });
});

describe('the amounts in a step', () => {
  it('stay as written when nothing changes', () => {
    const step = 'Add 2 1/2 cups of flour, 1 egg and ½ cup water; bake 20 minutes.';
    expect(texts(['2 1/2 cups flour', '1 egg'], [step])).toEqual([step]);
  });
  it('follow the servings, with water, and leave times and sizes alone', () => {
    expect(run(['2 1/2 cups flour', '1 egg'], ['Add 2 1/2 cups of flour, 1 egg and ½ cup water; bake 20 minutes in a 9-inch pan at 350°F.'], 2))
      .toEqual([{ text: 'Add 5 cups of flour, 2 eggs and 1 cup water; bake 20 minutes in a 9-inch pan at 350°F.', amounts: [] }]);
  });
  it('follow the measurements', () => {
    expect(texts(['200 g flour'], ['Stir in 200 g flour.'])).toEqual(['Stir in 1⅔ cups flour.']);
    expect(texts(['1 cup flour'], ['Stir in 1 cup (125 g) flour.'], 1, 'international')).toEqual(['Stir in 125 g flour.']);
  });
  it('don’t follow the servings when they are for each piece', () => {
    expect(texts(['1 cup cheese'], ['Top each with 2 tbsp cheese.'], 2)).toEqual(['Top each with 2 tbsp cheese.']);
    expect(run(['8 tortillas'], ['Lay 1 tortilla on a plate.'], 2)).toEqual([{ text: 'Lay 1 tortilla on a plate.', amounts: ['16 tortillas'] }]);
  });
});

describe('with sections', () => {
  const list = [
    { name: 'graham cracker crumbs', section: 'Crust' }, { name: 'granulated sugar', section: 'Crust' }, { name: 'unsalted butter', section: 'Crust' },
    { name: 'cream cheese', section: 'Filling' }, { name: 'granulated sugar', section: 'Filling' }, { name: 'eggs', section: 'Filling' },
  ].map((i, n) => ({ ...i, amount: n + 1, unit: '' }));
  const at = (steps: string[]) => stepAmounts(steps, list, 1, 'american').map((s) => s.amounts.map((a) => Number(a[0]) - 1));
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
