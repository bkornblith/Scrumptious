import { describe, expect, it } from 'vitest';
import { forServings, ingredientsIn } from '@/lib/amounts';
import { splitIngredient } from '@/lib/server/import/ingredient';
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
    ['30 g butter', '2 tbsp butter', '30 g butter'],
    ['5 g fine salt', '¾ tsp fine salt', '5 g fine salt'],
    ['250 ml chicken stock', '1 cup chicken stock', '250 ml chicken stock'],
    ['300 g jackfruit', '~2 cups jackfruit', '300 g jackfruit'],
    ['500 g beef mince', '1⅛ lb beef mince', '500 g beef mince'],
    ['200 g spaghetti', '7 oz spaghetti', '200 g spaghetti'],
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
