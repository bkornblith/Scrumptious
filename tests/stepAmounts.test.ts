import { describe, expect, it } from 'vitest';
import { onlyIngredient, splitIngredient } from '@/lib/ingredient';
import { stepAmounts } from '@/lib/stepAmounts';
import type { Measurements } from '@/lib/types';

const run = (lines: string[], steps: string[], scale = 1, to: Measurements = 'american') => stepAmounts(steps, lines.map((l) => onlyIngredient(splitIngredient(l))), scale, to);
/** The steps while cooking, with their amounts between stars. */
const cook = (lines: string[], steps: string[], scale = 1) =>
  run(lines, steps, scale).steps.map(({ text, marks }) => [...marks].reverse().reduce((t, m) => `${t.slice(0, m.at)}*${t.slice(m.at, m.end)}*${t.slice(m.end)}`, text));
const one = (line: string, step: string) => cook([line], [step])[0];
const texts = (lines: string[], steps: string[], scale = 1, to: Measurements = 'american') => run(lines, steps, scale, to).steps.map((s) => s.plain);

describe('cooking', () => {
  it('reads as Ben agreed', () => {
    expect(cook(
      ['1.5 lb chicken thighs', '1 tsp salt', '4 tbsp butter', '1 onion', '3 cloves garlic', '1 tbsp flour', '1 cup chicken stock', '1/2 cup parmesan cheese'],
      ['Season the chicken with salt, then brown it in half the butter for 6 minutes.', 'Add the onion and garlic and cook until soft.', 'Stir in 1 tbsp flour, then pour in 1 cup chicken stock.', 'Return the chicken and simmer for 20 minutes.', 'Finish with the remaining butter and the parmesan.'],
      1.5,
    )).toEqual([
      'Season *2¼ lb* chicken with *1½ tsp* salt, then brown it in half the butter *(3 tbsp)* for 6 minutes.',
      'Add *1½* onions and *4½ cloves* garlic and cook until soft.',
      'Stir in *1½ tbsp* flour, then pour in *1½ cups* chicken stock.',
      'Return the chicken and simmer for 20 minutes.',
      'Finish with the remaining butter *(3 tbsp)* and *¾ cup* parmesan.',
    ]);
  });
  it('gives the total at each step for what goes in bit by bit', () => {
    expect(cook(['1 tsp salt'], ['Add salt.', 'Season with the salt.'])).toEqual(['Add salt *(1 tsp in all)*.', 'Season with the salt *(1 tsp in all)*.']);
  });
  it.each([
    ['1 tbsp olive oil', 'Add a tablespoon of oil.', 'Add *a tablespoon* of oil.'],
    ['1 tbsp olive oil', 'Add the oil (1 tbsp).', 'Add the oil (*1 tbsp*).'],
    ['1 tbsp olive oil', 'Heat 1 tbsp (15 ml) of the oil.', 'Heat *1 tbsp (15 ml)* of the oil.'],
    ['1 tbsp olive oil', 'Rest 10 minutes then add oil.', 'Rest 10 minutes then add *1 tbsp* oil.'],
    ['1 tbsp olive oil', 'Heat to 350°F, then add the oil.', 'Heat to 350°F, then add *1 tbsp* oil.'],
    ['1 tbsp olive oil', 'Cut into 4 pieces, then add the oil.', 'Cut into 4 pieces, then add *1 tbsp* oil.'],
    ['4 oz butter', 'Butter a baking dish.', 'Butter a baking dish.'],
    ['4 oz butter', 'Add the peanut butter.', 'Add the peanut butter.'],
    ['2 tbsp soy sauce', 'Simmer the sauce for 5 minutes, then add soy sauce.', 'Simmer the sauce for 5 minutes, then add *2 tbsp* soy sauce.'],
    ['4 chicken breasts', 'Season the chicken.', 'Season the chicken *(4 breasts)*.'],
    ['3 garlic cloves', 'Add the garlic.', 'Add the garlic *(3 cloves)*.'],
    ['1 lime', 'Serve with lime wedges.', 'Serve with lime wedges *(1 lime)*.'],
    ['2 onions', 'Add the finely chopped onions.', 'Add *2* finely chopped onions.'],
    ['1 cup milk', 'Stir a little of the milk into it.', 'Stir a little of the milk *(1 cup)* into it.'],
    ['1 cup flour', 'Flour goes in first.', '*1 cup* flour goes in first.'],
    ['1 cup rice', 'Cook the rice: cover the rice with water.', 'Cook the rice: cover *1 cup* rice with water.'],
  ])('with %s, "%s"', (line, step, expected) => expect(one(line, step)).toBe(expected));
  it('leaves out what is already in, and what has no amount', () => {
    expect(cook(['1 cup oats', 'Salt'], ['Add the oats and salt.', 'Stir until the oats are coated.'])).toEqual(['Add *1 cup* oats and salt.', 'Stir until the oats are coated.']);
  });
  it('takes the right one when something is listed more than once', () => {
    expect(cook(['2 cups flour', '2 tsp salt', '1 cup cornstarch', '1 tsp salt'], ['Mix the flour and salt.', 'Whisk the cornstarch and salt.'])).toEqual(['Mix *2 cups* flour and *2 tsp* salt.', 'Whisk *1 cup* cornstarch and *1 tsp* salt.']);
  });
  it('lists the ingredients a step only counts or calls all of them', () => {
    const list = ['1 cup oil', '2 tbsp vinegar', '1 tbsp honey', '1 onion'];
    expect(cook(list, ['Combine the first 3 ingredients.', 'Add the remaining ingredients and stir.'])).toEqual(['Combine the first 3 ingredients *(1 cup oil, 2 tbsp vinegar, 1 tbsp honey)*.', 'Add the remaining ingredients *(1 onion)* and stir.']);
    expect(cook(list, ['Stir until all the ingredients are combined.'])[0]).not.toContain('*');
  });
});

describe('the catch for what no step names', () => {
  it('finds it under another name', () => {
    expect(one('8 oz elbows', 'Boil the pasta for 8 minutes.')).toBe('Boil *½ lb* pasta for 8 minutes.');
    expect(one('2 scallions', 'Top with the green onions.')).toBe('Top with the green onions *(2 scallions)*.');
    expect(one('1/4 cup dried wakame seaweed', 'Soak the wakame.')).toBe('Soak *¼ cup* wakame.');
  });
  it('finds it in a group', () => {
    expect(cook(['2 cups flour', '1 tsp baking soda', '2 eggs', '1 cup milk'], ['Whisk the dry ingredients.', 'Beat the wet ingredients, then add to the dry ingredients.']))
      .toEqual(['Whisk the dry ingredients *(2 cups flour, 1 tsp baking soda)*.', 'Beat the wet ingredients *(2 eggs, 1 cup milk)*, then add to the dry ingredients.']);
    expect(one('1 tsp cumin', 'Stir in the spices.')).toBe('Stir in the spices *(1 tsp cumin)*.');
  });
  it('doesn’t take another ingredient’s words', () => {
    expect(run(['1 cup peanut noodles', '2 cups rice noodles'], ['Boil the rice noodles.']).left).toEqual(['1 cup peanut noodles']);
  });
  it('says what is left, for the chosen servings', () => {
    expect(run(['1 tbsp honey', '1 onion', 'Salt'], ['Fry the onion.'], 2).left).toEqual(['2 tbsp honey']);
  });
});

describe('the amounts in a step', () => {
  it('stay as written when nothing changes', () => {
    const step = 'Add 2 1/2 cups of flour, 1 egg and ½ cup water; bake 20 minutes.';
    expect(texts(['2 1/2 cups flour', '1 egg'], [step])).toEqual([step]);
  });
  it('follow the servings, with water, and leave times and sizes alone', () => {
    expect(cook(['2 1/2 cups flour', '1 egg'], ['Add 2 1/2 cups of flour, 1 egg and ½ cup water; bake 20 minutes in a 9-inch pan at 350°F.'], 2))
      .toEqual(['Add *5 cups* of flour, *2* eggs and *1 cup* water; bake 20 minutes in a 9-inch pan at 350°F.']);
  });
  it('follow the measurements', () => {
    expect(texts(['200 g flour'], ['Stir in 200 g flour.'])).toEqual(['Stir in 1⅔ cups flour.']);
    expect(texts(['1 cup flour'], ['Stir in 1 cup (125 g) flour.'], 1, 'international')).toEqual(['Stir in 125 g flour.']);
  });
  it('don’t follow the servings when they are for each piece', () => {
    expect(texts(['1 cup cheese'], ['Top each with 2 tbsp cheese.'], 2)).toEqual(['Top each with 2 tbsp cheese.']);
    expect(cook(['8 tortillas'], ['Lay 1 tortilla on a plate.'], 2)).toEqual(['Lay 1 tortilla *(16 in all)* on a plate.']);
  });
});

describe('with sections', () => {
  const list = [
    { name: 'graham cracker crumbs', section: 'Crust' }, { name: 'granulated sugar', section: 'Crust' }, { name: 'unsalted butter', section: 'Crust' },
    { name: 'cream cheese', section: 'Filling' }, { name: 'granulated sugar', section: 'Filling' }, { name: 'eggs', section: 'Filling' },
  ].map((i, n) => ({ ...i, amount: n + 1, unit: 'cup' }));
  /** Which ingredients have their amount in each step. */
  const at = (steps: string[]) => stepAmounts(steps, list, 1, 'american').steps.map((s) => s.marks.flatMap((m) => [...s.text.slice(m.at, m.end).matchAll(/(\d) cup/g)].map((c) => Number(c[1]) - 1)));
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
