import { describe, expect, it } from 'vitest';
import { guessFilter, labelOf, matching, timeFilter, toggled, type Filters } from '@/lib/filter';
import type { RecipeSummary } from '@/lib/types';

const recipe = (title: string, category: string, minutes: number, source: string, ingredients: string[] = []): RecipeSummary =>
  ({ id: title, title, category, minutes, source, link: '', ingredients, stepCount: 1 });
const ALL = [
  recipe('Tomato soup', 'Soup', 25, 'Family', ['tomatoes, canned', 'cream']),
  recipe('Chicken noodle soup', 'Soup', 50, 'Sunday Skillet', ['chicken']),
  recipe('Chicken tacos', 'Mexican', 30, 'Sunday Skillet', ['tortillas']),
  recipe('30 clove chicken', 'Dinner', 90, 'Family', ['garlic']),
  recipe('Untimed salad', '', 0, ''),
];
const NONE: Filters = { categories: [], sources: [], maxMinutes: 0 };
const guess = (typed: string, filters = NONE) => {
  const g = guessFilter(ALL, filters, typed);
  return g && [labelOf(g.filter), g.rest, g.before];
};
const found = (typed: string, filters = NONE) => matching(ALL, filters, typed, guessFilter(ALL, filters, typed)).map((r) => r.title);

describe('finishing a filter', () => {
  it('finishes categories first, then sources, whatever the capitals', () => {
    expect(guess('s')).toEqual(['Soup', 'oup', '']);
    expect(guess('SUN')).toEqual(['Sunday Skillet', 'day Skillet', '']);
    expect(guess('sunday sk')).toEqual(['Sunday Skillet', 'illet', '']);
    expect(guess('soup')).toEqual(['Soup', '', '']);
  });

  it('reads the end of what is typed, and keeps the rest', () => {
    expect(guess('chicken 30')).toEqual(['30 min or less', ' min or less', 'chicken']);
    expect(guess('chicken 1 h')).toEqual(['1 hour or less', 'our or less', 'chicken']);
  });

  it('offers nothing for other words, nothing typed, or a filter already picked', () => {
    for (const typed of ['', ' ', 'zzz', 'so ']) expect(guess(typed), typed).toBeNull();
    expect(guess('soup', { ...NONE, categories: ['Soup'] })).toBeNull();
  });
});

describe('what fits', () => {
  it('needs every word, in any order and place, and names the ingredient it found', () => {
    expect(found('soup chicken')).toEqual(['Chicken noodle soup']);
    expect(found('family cream')).toEqual(['Tomato soup']);
    expect(matching(ALL, NONE, 'tomatoes', null).map((r) => r.hit)).toEqual(['tomatoes']);
    expect(matching(ALL, NONE, 'tomato', null)[0].hit).toBe('');
  });

  it('counts a time while it is typed, without losing names that hold the number', () => {
    expect(found('chicken 30')).toEqual(['Chicken tacos', '30 clove chicken']);
    expect(found('30')).toEqual(['Tomato soup', 'Chicken tacos', '30 clove chicken']);
  });

  it('narrows by each kind, with several categories side by side', () => {
    expect(found('', { ...NONE, categories: ['Soup', 'Mexican'], maxMinutes: 30 })).toEqual(['Tomato soup', 'Chicken tacos']);
    expect(found('', { ...NONE, categories: ['Soup'], sources: ['Family'] })).toEqual(['Tomato soup']);
    expect(found('', { ...NONE, maxMinutes: 60 })).not.toContain('Untimed salad');
  });
});

it('picks and drops a filter', () => {
  expect(toggled({ ...NONE, sources: ['Family'] }, { kind: 'source', value: 'Blog' })).toEqual({ sources: ['Family', 'Blog'] });
  expect(toggled({ ...NONE, sources: ['Family'] }, { kind: 'source', value: 'Family' })).toEqual({ sources: [] });
  expect(toggled({ ...NONE, maxMinutes: 30 }, { kind: 'time', value: 60 })).toEqual({ maxMinutes: 60 });
  expect([0, 15, 16, 60, 61].map((m) => timeFilter(m)?.value)).toEqual([undefined, 15, 30, 60, undefined]);
});
