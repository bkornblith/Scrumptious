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

describe('a recipe of Ben’s that mixed up its water', () => {
  const sections: [string, string[]][] = [
    ['For stir-frying', ['1 lb mushrooms', '1 tbsp sesame oil', '4 cloves garlic', '10 thin slices ginger', '2 scallions', '1 small carrot']],
    ['For braising', ['2 tbsp soy sauce', '1-2 tbsp vegetarian oyster sauce', '1 tbsp sugar', '1/2 tsp Chinese 5 spice powder', '1/2 lb fried tofu', '2 cups vegetable broth']],
    ['Corn starch slurry', ['1 1/2 tbsp corn starch', '3 tbsp water']],
  ];
  const list = sections.flatMap(([section, lines]) => lines.map((l) => ({ ...onlyIngredient(splitIngredient(l)), section })));
  const steps = [
    'Heat a wok and add the mushrooms.',
    'Leave the mushrooms untouched to release all the water/moisture. Once you get a nice browning, move the mushrooms around to cook the remaining sides.',
    'Add the sesame oil. Add the garlic and thinly sliced ginger. Stir-fry for 1-2 minutes until aromatic and the garlic has some browning.',
    'Add the scallions and carrot.',
    'Add the soy sauce, vegetarian oyster sauce, sugar, and Chinese 5 spice powder. Add the fried tofu then mix well.',
    'Add the vegetable broth. Leave this to cook at a gentle simmer for 4-5 minutes to allow the tofu to absorb the flavors of the sauce.',
    'Meanwhile, mix together the cornstarch and room temperature water in a small bowl.',
    'Over low heat, pour the slurry and then carefully mix the sauce. It’ll start to thicken from the cornstarch. Taste the sauce and season this with more soy sauce/veg oyster sauce for extra flavor, or sugar for extra sweetness.',
    'Serve while hot with steamed rice and garnish with scallions.',
  ];
  it('puts each amount where it goes in', () => {
    const { steps: shown, left } = stepAmounts(steps, list, 1, 'american');
    expect(shown.map((s) => s.marks.map((m) => s.text.slice(m.at, m.end)))).toEqual([
      ['1 lb'], [], ['1 tbsp', '4 cloves', '(10 thin slices)'], ['2', '1'], ['2 tbsp', '1–2 tbsp', '1 tbsp', '½ tsp', '½ lb'], ['2 cups'], ['1½ tbsp', '(3 tbsp)'], [], [],
    ]);
    expect(left).toEqual([]);
  });
  it('leaves water a step boils to itself', () => {
    const boil = ['Boil the water and cook the mushrooms in it.', ...steps.slice(2)];
    const { steps: shown } = stepAmounts(boil, list, 1, 'american');
    expect(shown[0].text).toBe('Boil the water and cook 1 lb mushrooms in it.');
    expect(shown[5].text).toContain('water (3 tbsp)');
  });
  it.each(['Cook until the water has evaporated.', 'Squeeze out the excess water.', 'Let the spinach give off its water.', 'Simmer while the rice absorbs the water.', 'Discard the water.'])('knows "%s" uses none', (step) => {
    const { steps: shown, left } = stepAmounts([step], [{ amount: 3, unit: 'tbsp', name: 'water' }], 1, 'american');
    expect(shown[0].marks).toEqual([]);
    // It is said above the first step instead of being put in the wrong place.
    expect(left).toEqual(['3 tbsp water']);
  });
});

it('measures something that is got ready first only there, not again where it goes in', () => {
  expect(cook(['2 Large eggs'], ['Beat eggs and set aside', 'Pour eggs onto the beef and tomatoes.'])).toEqual(['Beat *2* eggs and set aside', 'Pour eggs onto the beef and tomatoes.']);
});
it('measures it where it is first named, by whichever name', () => {
  expect(cook(['1 lb ground beef'], ['Add the beef and cook until the ground beef is brown.'])).toEqual(['Add *1 lb* beef and cook until the ground beef is brown.']);
});
it.each(['Large', 'large', 'extra large', 'extra-large', 'jumbo', 'medium', 'small', 'fresh large', 'organic', 'free-range', 'pasture raised', 'room temperature', 'farm'])('finds "%s eggs" as the eggs', (words) => {
  expect(cook([`2 ${words} eggs`], ['Add the eggs.'])).toEqual(['Add *2* eggs.']);
});
it.each([
  ['2 tbsp low sodium soy sauce', 'soy sauce'], ['1 cup full fat coconut milk', 'coconut milk'], ['1 cup low-fat Greek yogurt', 'yogurt'], ['2 cups finely chopped Roma tomatoes', 'tomatoes'], ['1 lb 85% lean ground beef', 'ground beef'], ['2 cups packed baby spinach', 'spinach'],
])('finds "%s" as the %s', (line, name) => {
  expect(cook([line], [`Add the ${name}.`])[0]).toMatch(/^Add \*.+\* /);
});

it.each([['1 tsp chili oil', 'Boil the pasta.'], ['2 eggs', 'Fry the eggplant.'], ['1 cup diced ham', 'Crush the graham crackers.'], ['1 cup jasmine rice', 'The price is right.']])('doesn’t find "%s" inside another word', (line, step) => {
  expect(cook([line], [step])).toEqual([step]);
});
it('doesn’t say that an ingredient is missing when a tip uses it', () => {
  const list = ['1 tsp chili oil', '4 tbsp water', '1 lb beef', '1 bunch cilantro'].map((l) => onlyIngredient(splitIngredient(l)));
  const left = (...tips: string[]) => stepAmounts(['Fry the beef.'], list, 1, 'american', tips).left;
  expect(left()).toEqual(['1 tsp chili oil', '4 tbsp water', '1 bunch cilantro']);
  expect(left('Finish with 1 tsp chili oil.', 'Make a slurry with 4 tbsp water.')).toEqual(['1 bunch cilantro']);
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
  it('goes by the amount a step gives when it uses more than one section, as in Ben’s beef and tomatoes', () => {
    const lists: [string, string[]][] = [
      ['', ['3/4 lb ground beef', '2 cups tomatoes', '2 large eggs', '1 tbsp Shaoxing wine', '1 tbsp ketchup', '2 tsp sugar', '1/2 tbsp light soy sauce', '1/4 tsp salt', '1 1/2 tsp corn starch', '4 tbsp water', '2 tbsp oil']],
      ['Ingredients for marinade', ['1 tsp sugar', '1 tsp corn starch', '1 tsp light soy sauce', '1/4 tsp garlic powder', '1/4 tsp salt', '1 1/2 tsp oil']],
    ];
    const list = lists.flatMap(([section, lines]) => lines.map((l) => ({ ...onlyIngredient(splitIngredient(l)), section })));
    const steps = [
      'Marinate beef with 1 tsp sugar, 1 tsp corn starch, 1 tsp light soy sauce, 1/4 tsp garlic powder and 1/4 tsp salt. Mix well. Add 1 1/2 tsp oil and mix well again.',
      'Heat wok to high heat. Add oil and add the beef to the wok.',
      'Add tomatoes. Add Shaoxing wine, ketchup, sugar, light soy sauce and salt.',
      'Beat the eggs and pour them in.',
    ];
    const { steps: shown, left } = stepAmounts(steps, list, 2, 'american', ['Prepare slurry with 1 1/2 tsp corn starch and 4 tbsp water']);
    expect(left).toEqual([]);
    expect(shown.slice(0, 3).map(({ text }) => text)).toEqual([
      'Marinate 1½ lb beef with 2 tsp sugar, 2 tsp corn starch, 2 tsp light soy sauce, ½ tsp garlic powder and ½ tsp salt. Mix well. Add 3 tsp oil and mix well again.',
      'Heat wok to high heat. Add 4 tbsp oil and add the beef to the wok.',
      'Add 4 cups tomatoes. Add 2 tbsp Shaoxing wine, 2 tbsp ketchup, 4 tsp sugar, 1 tbsp light soy sauce and ½ tsp salt.',
    ]);
    expect(shown[0].marks).toHaveLength(7);
  });
  it('says nothing when either could be meant', () => {
    expect(at(['Measure the sugar.'])).toEqual([[]]);
  });
});
