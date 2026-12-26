import { expect, it } from 'vitest';
import { apply, NOTHING, outdated, withAnswer, withRecipe, type Change, type Saved } from '@/lib/changes';
import { cleanRecipe, summarize } from '@/lib/recipe';
import type { Recipe, Settings } from '@/lib/types';

const settings: Settings = { measurements: 'american', pictures: false, theme: 'panels' };
const recipe = (id: string, title: string, version?: string): Recipe => ({ ...cleanRecipe({ title }), id, version });
const [soup, bread] = [recipe('soup-soup', 'Soup', '1'), recipe('bread-bread', 'Bread', '1')];
const saved: Saved = [soup, bread].reduce(withRecipe, { ...NOTHING, list: [], groceries: [], settings });

it('shows changes in the order they were made, over what the server has', () => {
  const changes: Change[] = [
    { kind: 'save', recipe: recipe(soup.id, 'Better soup') },
    { kind: 'remove', id: bread.id },
    { kind: 'settings', settings: { ...settings, pictures: true } },
    { kind: 'groceries', change: { put: [{ id: 'a', amount: null, unit: '', name: 'milk', scale: 1, done: false }] } },
    { kind: 'groceries', change: { done: { a: true } } },
  ];
  const now = changes.reduce(apply, saved);
  expect(now.list?.map((r) => r.title)).toEqual(['Better soup']);
  expect(Object.keys(now.copies)).toEqual([soup.id]);
  expect(now.settings?.pictures).toBe(true);
  expect(now.groceries).toMatchObject([{ name: 'milk', done: true }]);
  expect(saved.list).toHaveLength(2);
});

it('knows which copies are missing or old, and drops those of deleted recipes', () => {
  expect(outdated(saved)).toEqual([]);
  const pie = recipe('pie-pie-pie', 'Pie'); // Saved before there were versions.
  const next = withAnswer(saved, { recipes: [summarize({ ...soup, version: '2' }), summarize(pie)], groceries: [], settings });
  expect(outdated(next)).toEqual([soup.id, pie.id]);
  expect(Object.keys(next.copies)).toEqual([soup.id]);
  expect(outdated(withRecipe(next, pie))).toEqual([soup.id]);
});
