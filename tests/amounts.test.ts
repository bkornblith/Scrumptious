import { describe, expect, it } from 'vitest';
import { amountFor, ingredientsIn } from '@/lib/amounts';

const amount = (a: string, name: string, scale = 1, mode: 'written' | 'cups' | 'grams' = 'written') => amountFor({ amount: a, name }, scale, mode);

describe('amountFor', () => {
  it('leaves amounts as written', () => {
    expect(amount('1 1/2 cups', 'rice')).toBe('1½ cups');
    expect(amount('3/8 tsp', 'salt')).toBe('⅜ tsp');
    expect(amount('a pinch', 'salt')).toBe('a pinch');
    expect(amount('', 'salt')).toBe('');
  });
  it('scales', () => {
    expect(amount('1 1/2 cups', 'rice', 2)).toBe('3 cups');
    expect(amount('1', 'egg', 0.5)).toBe('½');
    expect(amount('2-3', 'carrots', 2)).toBe('4–6');
    expect(amount('2 cloves', 'garlic', 2)).toBe('4 cloves');
    expect(amount('1.5 kg', 'potatoes', 2)).toBe('3 kg');
    expect(amount('1 cup (125 g)', 'flour', 2)).toBe('2 cups (250 g)');
    expect(amount('1 cup + 2 tbsp', 'flour', 2)).toBe('2 cups + 4 tbsp');
    expect(amount('a pinch', 'salt', 2)).toBe('a pinch');
  });
  it('converts both ways', () => {
    expect(amount('1 cup', 'all-purpose flour', 1, 'grams')).toBe('125 g');
    expect(amount('1 cup', 'whole milk', 1, 'grams')).toBe('240 ml');
    expect(amount('1 cup', 'mystery', 1, 'grams')).toBe('~150 g');
    expect(amount('250 g', 'bread flour', 1, 'cups')).toBe('2 cups');
    expect(amount('1 lb', 'beef', 1, 'grams')).toBe('455 g');
  });
  it.each([
    ['300 g', 'potatoes, diced', '2⅛ cups'],
    ['8 oz', 'cheddar, grated', '2 cups'],
    ['225 g', 'cream cheese', '1 cup'],
    ['200 g', 'butternut squash', '1⅜ cups'],
    ['100 g', 'sugar', '½ cup'],
    ['30 g', 'butter', '2 tbsp'],
    ['5 g', 'fine salt', '¾ tsp'],
    ['250 ml', 'chicken stock', '1 cup'],
    ['1 l', 'water', '4⅛ cups'],
    ['8 fl oz', 'milk', '1 cup'],
    ['300 g', 'jackfruit', '~2 cups'],
    ['500 g', 'chicken thighs', '1⅛ lb'],
    ['200 g', 'spaghetti', '7 oz'],
    ['2 tbsp', 'oil', '2 tbsp'],
    ['3', 'carrots', '3'],
  ])('turns %s of %s into %s', (a, name, expected) => {
    expect(amount(a, name, 1, 'cups')).toBe(expected);
  });
  it('prefers a weight the recipe gives', () => {
    expect(amount('1 cup (140 g)', 'flour', 1, 'grams')).toBe('140 g');
    expect(amount('140 g (1 cup)', 'flour', 1, 'cups')).toBe('1 cup');
  });
  it('does not misread decimal commas', () => {
    expect(amount('1,5 dl', 'milk', 2)).toBe('1,5 dl');
  });
});

it('finds the ingredients a step uses', () => {
  const list = ['coconut oil', 'coconut milk', 'onion, diced', 'garlic cloves', 'tomatoes'].map((name) => ({ amount: '1', name }));
  expect(ingredientsIn('Fry the onion and garlic in the coconut oil.', list).map((i) => i.name)).toEqual(['coconut oil', 'onion, diced', 'garlic cloves']);
});
