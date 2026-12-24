import { describe, expect, it } from 'vitest';
import { forServings, ingredientsIn } from '@/lib/amounts';
import type { Ingredient } from '@/lib/types';

const shown = (amount: Ingredient['amount'], unit: string, scale = 1, name = 'thing', max?: number) => {
  const i = forServings({ amount, max, unit, name }, scale);
  return name === 'thing' ? i.amount : `${i.amount} ${i.name}`;
};

describe('forServings', () => {
  it('shows amounts exactly as the recipe gives them', () => {
    expect(shown(1.5, 'cup')).toBe('1½ cups');
    expect(shown(1 / 3, 'cup')).toBe('⅓ cup');
    expect(shown(62, 'g')).toBe('62 g');
    expect(shown(0.125, 'kg')).toBe('0.125 kg');
    expect(shown(1.4, 'lb')).toBe('1.4 lb');
    expect(shown(500, 'g', 1, 'beef')).toBe('500 g beef');
    expect(shown(null, 'pinch')).toBe('pinch');
    expect(shown(null, '')).toBe('');
  });
  it('scales in the same unit', () => {
    expect(shown(1.5, 'cup', 2)).toBe('3 cups');
    expect(shown(1, '', 0.5)).toBe('½');
    expect(shown(2, '', 2, 'thing', 3)).toBe('4–6');
    expect(shown(1, 'clove', 2)).toBe('2 cloves');
    expect(shown(125, 'g', 1.5)).toBe('190 g');
    expect(shown(null, 'pinch', 2)).toBe('pinch');
  });
  it('scales a second measure, but not the size of a can', () => {
    expect(shown(1, 'cup', 2, 'flour (125 g), sifted')).toBe('2 cups flour (250 g), sifted');
    expect(shown(1, 'cup', 2, 'sugar (plus 2 tbsp)')).toBe('2 cups sugar (plus 4 tbsp)');
    expect(shown(1, 'can', 2, 'tomatoes (400 g)')).toBe('2 cans tomatoes (400 g)');
    expect(shown(1, 'lb', 2, 'chicken breasts (8 oz each)')).toBe('2 lb chicken breasts (8 oz each)');
  });
});

it('finds the ingredients a step uses', () => {
  const list = ['coconut oil', 'coconut milk', 'onion, diced', 'garlic cloves', 'tomatoes'].map((name) => ({ name }));
  expect(ingredientsIn('Fry the onion and garlic in the coconut oil.', list).map((i) => i.name)).toEqual(['coconut oil', 'onion, diced', 'garlic cloves']);
});
