import { describe, expect, it } from 'vitest';
import { isPrivateAddress } from '@/lib/server/import/fetch';
import { guessCategory, guessSteps, minutesIn } from '@/lib/server/import/guess';
import { splitIngredient } from '@/lib/server/import/ingredient';
import { isoMinutes, parseRecipe } from '@/lib/server/import/parse';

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
      ingredients: [{ amount: '1 1/2 cups', name: 'milk' }, { amount: '8 ounces', name: 'cheddar, grated' }],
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
    expect(found).toMatchObject({ title: 'Toast', minutes: 5, ingredients: [{ amount: '2 slices', name: 'bread' }], steps: [{ text: 'Toast it.' }, { text: 'Butter it.' }] });
  });
  it('falls back to headings and lists', () => {
    const found = parseRecipe('<h1>Gran’s stew</h1><h2>Ingredients</h2><h3>Base</h3><ul><li>1 onion</li></ul><h2>Method</h2><ol><li>Cook it.</li></ol><h2>Comments</h2><ul><li>Yum</li></ul>', URL_);
    expect(found).toMatchObject({ title: 'Gran’s stew', ingredients: [{ amount: '1', name: 'onion' }], steps: [{ text: 'Cook it.' }] });
    expect(found?.steps).toHaveLength(1);
  });
  it('finds nothing on other pages, and copes with very deep ones', () => {
    expect(parseRecipe('<h1>News</h1><p>Hello</p>', URL_)).toBeNull();
    expect(parseRecipe('<div>'.repeat(20000), URL_)).toBeNull();
  });
});

it.each([
  ['1½ cups (190g) all-purpose flour, sifted', '1 1/2 cups (190g)', 'all-purpose flour, sifted'],
  ['1 (14-ounce) can chickpeas', '1', '(14-ounce) can chickpeas'],
  ['2 to 3 tablespoons of olive oil', '2 to 3 tablespoons', 'olive oil'],
  ['2 large eggs', '2', 'large eggs'],
  ['500g/1lb 2oz plain flour', '500 g', 'plain flour'],
  ['1 cup/240ml milk', '1 cup (240ml)', 'milk'],
  ['1 cup plus 2 tablespoons sugar', '1 cup + 2 tablespoons', 'sugar'],
  ['1 tsp. salt', '1 tsp', 'salt'],
  ['A pinch of saffron', 'pinch', 'saffron'],
  ['Salt and pepper', '', 'Salt and pepper'],
  ['3 garlic cloves, minced', '3', 'garlic cloves, minced'],
  ['1 cup (packed) basil', '1 cup', '(packed) basil'],
  ['2% milk', '', '2% milk'],
])('splits %s', (line, amount, name) => {
  expect(splitIngredient(line)).toEqual({ amount, name });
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
