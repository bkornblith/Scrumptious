import { describe, expect, it } from 'vitest';
import { isPrivateAddress } from '@/lib/server/import/fetch';
import { guessCategory, guessSteps, minutesIn } from '@/lib/server/import/guess';
import { splitIngredient } from '@/lib/server/import/ingredient';
import { isoMinutes, parseRecipe } from '@/lib/server/import/parse';
import type { Ingredient } from '@/lib/types';

const URL_ = 'https://food.example/salmon';
const ld = (data: unknown) => `<html><head><meta property="og:site_name" content="Food &amp; Co"><script type="application/ld+json">${typeof data === 'string' ? data : JSON.stringify(data)}</script></head><body><h1>Page</h1></body></html>`;

describe('parseRecipe', () => {
  it('reads JSON-LD inside a graph, with sections and pictures', () => {
    const found = parseRecipe(ld({
      '@graph': [{ '@type': 'WebPage' }, {
        '@type': ['Recipe', 'NewsArticle'], name: 'Mac &amp;amp; Cheese', recipeYield: ['6', '6 servings'], totalTime: 'PT1H5M', recipeCategory: 'Main Course, Pasta',
        image: [{ '@type': 'ImageObject', url: '/hero.jpg' }], recipeIngredient: ['1 &frac12; cups milk', '<b>8 ounces</b> cheddar, grated'],
        recipeInstructions: [{ '@type': 'HowToSection', name: 'Sauce', itemListElement: [{ '@type': 'HowToStep', text: '<p>Warm the milk.</p>', image: 'https://cdn.example/1.jpg' }, { '@type': 'HowToStep', text: 'Add cheese.' }] }],
      }],
    }), URL_);
    expect(found).toMatchObject({
      title: 'Mac & Cheese', serves: 6, minutes: 65, siteName: 'Food & Co', picture: 'https://food.example/hero.jpg', categories: ['Main Course', 'Pasta'],
      ingredients: [{ amount: 1.5, unit: 'cup', name: 'milk' }, { amount: 8, unit: 'oz', name: 'cheddar, grated' }],
      steps: [{ text: 'Warm the milk.', picture: 'https://cdn.example/1.jpg' }, { text: 'Add cheese.', picture: '' }],
    });
  });
  it('splits instructions given as one block of text, and survives raw line breaks', () => {
    const found = parseRecipe(ld('{"@type":"Recipe","name":"Soup","recipeIngredient":["water"],"recipeInstructions":"1. Boil.\n2. Serve."}'), URL_);
    expect(found?.steps.map((s) => s.text)).toEqual(['Boil.', 'Serve.']);
    const block = parseRecipe(ld({ '@type': 'Recipe', name: 'Soup', recipeInstructions: '1. Boil.\n2. Serve.' }), URL_);
    expect(block?.steps.map((s) => s.text)).toEqual(['Boil.', 'Serve.']);
  });
  it('reads microdata', () => {
    const found = parseRecipe(`<div itemscope itemtype="http://schema.org/Recipe"><h2 itemprop="name">Toast</h2><time itemprop="totalTime" datetime="PT5M">5</time>
      <li itemprop="recipeIngredient">2 slices bread</li><div itemprop="recipeInstructions"><ol><li>Toast it.</li><li>Butter it.</li></ol></div></div>`, URL_);
    expect(found).toMatchObject({ title: 'Toast', minutes: 5, ingredients: [{ amount: 2, unit: 'slice', name: 'bread' }], steps: [{ text: 'Toast it.' }, { text: 'Butter it.' }] });
  });
  it('falls back to headings and lists', () => {
    const found = parseRecipe('<h1>Gran’s stew</h1><h2>Ingredients</h2><h3>Base</h3><ul><li>1 onion</li></ul><h2>Method</h2><ol><li>Cook it.</li></ol><h2>Comments</h2><ul><li>Yum</li></ul>', URL_);
    expect(found).toMatchObject({ title: 'Gran’s stew', ingredients: [{ amount: 1, unit: '', name: 'onion' }], steps: [{ text: 'Cook it.' }] });
    expect(found?.steps).toHaveLength(1);
  });
  it('finds nothing on other pages, and copes with very deep ones', () => {
    expect(parseRecipe('<h1>News</h1><p>Hello</p>', URL_)).toBeNull();
    expect(parseRecipe('<div>'.repeat(20000), URL_)).toBeNull();
  });
});

it.each<[string, Ingredient]>([
  ['1½ cups (190g) all-purpose flour, sifted', { amount: 1.5, unit: 'cup', name: 'all-purpose flour (190g), sifted' }],
  ['1 (14-ounce) can chickpeas', { amount: 1, unit: 'can', name: 'chickpeas (14-ounce)' }],
  ['2 x 400g tins tomatoes', { amount: 2, unit: 'tin', name: 'tomatoes (400g)' }],
  ['28-ounce can crushed tomatoes', { amount: 1, unit: 'can', name: 'crushed tomatoes (28-ounce)' }],
  ['400 g can chopped tomatoes', { amount: 1, unit: 'can', name: 'chopped tomatoes (400 g)' }],
  ['2 to 3 tablespoons of olive oil', { amount: 2, max: 3, unit: 'tbsp', name: 'olive oil' }],
  ['2 large eggs', { amount: 2, unit: '', name: 'large eggs' }],
  ['500g/1lb 2oz plain flour', { amount: 500, unit: 'g', name: 'plain flour (1lb 2oz)' }],
  ['1 cup/240ml milk', { amount: 1, unit: 'cup', name: 'milk (240ml)' }],
  ['1 cup plus 2 tablespoons sugar', { amount: 1, unit: 'cup', name: 'sugar (plus 2 tablespoons)' }],
  ['1 tsp. salt', { amount: 1, unit: 'tsp', name: 'salt' }],
  ['2 T butter', { amount: 2, unit: 'tbsp', name: 'butter' }],
  ['A pinch of saffron', { amount: null, unit: 'pinch', name: 'saffron' }],
  ['Salt and pepper', { amount: null, unit: '', name: 'Salt and pepper' }],
  ['3 garlic cloves, minced', { amount: 3, unit: '', name: 'garlic cloves, minced' }],
  ['4 cloves garlic', { amount: 4, unit: 'clove', name: 'garlic' }],
  ['1 cup (packed) basil', { amount: 1, unit: 'cup', name: '(packed) basil' }],
  ['2% milk', { amount: null, unit: '', name: '2% milk' }],
  ['1,5 dl milk', { amount: null, unit: '', name: '1,5 dl milk' }],
])('splits %s', (line, expected) => {
  expect(splitIngredient(line)).toEqual(expected);
});

it('reads times', () => {
  expect([isoMinutes('PT1H30M'), isoMinutes('P0DT45M'), isoMinutes('PT90M'), isoMinutes('soon')]).toEqual([90, 45, 90, 0]);
  expect(['Bake for 15 to 20 minutes.', 'Rest 1 hour 30 minutes', 'Chill 1½ hours', 'a 10-minute rest', 'Stir.'].map(minutesIn)).toEqual([15, 90, 90, 10, 0]);
});

it('guesses categories, preferring ones already in use', () => {
  expect(guessCategory(['main course'], 'Curry', [])).toBe('Dinner');
  expect(guessCategory(['Weeknight'], 'Curry', ['Weeknight'])).toBe('Weeknight');
  expect(guessCategory([], 'Banana Bread', [])).toBe('Bread');
  expect(guessCategory([], 'Thing', [])).toBe('Uncategorized');
});

it('guesses which steps overlap', () => {
  const steps = guessSteps(['Preheat the oven to 350°F.', 'Mix the batter.', 'Fold in the nuts.', 'Bake for 30 minutes.', 'Meanwhile, whisk the glaze.', 'Drizzle and serve.'].map((text) => ({ text, picture: '' })));
  expect(steps.map((s) => s.starts)).toEqual(['after', 'with', 2, 'after', 'with', 'after']);
  expect(steps[3]).toMatchObject({ minutes: 30, handsOff: true });
});

it('refuses private addresses', () => {
  expect(['127.0.0.1', '10.1.2.3', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1'].every(isPrivateAddress)).toBe(true);
  expect(['8.8.8.8', '2606:4700::1111'].some(isPrivateAddress)).toBe(false);
});
