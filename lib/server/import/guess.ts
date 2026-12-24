import type { Starts } from '../../types';
import { linesOf } from './lines';

const KINDS: [string, RegExp][] = [
  ['Breakfast', /breakfast|brunch|pancake|waffle|granola|omelet/],
  ['Dessert', /dessert|cookie|cake|pie|brownie|tart|candy|ice cream|pudding|sweet treat|pastr/],
  ['Bread', /\bbreads?\b|focaccia|bagel|sourdough|\brolls?\b|muffin/],
  ['Drinks', /drink|beverage|cocktail|smoothie/],
  ['Soup', /soup|stew|chowder/],
  ['Sides', /\bsides?\b|side dish|salad|appetizer|starter|snack|\bdips?\b|sauce|condiment/],
  ['Dinner', /dinner|main|entr[eé]e|supper|lunch|pasta|curry/],
];

/** One of the categories already in use when it fits, otherwise a common one. */
export function guessCategory(given: string[], title: string, existing: string[]): string {
  for (const name of given) {
    const known = existing.find((c) => c.toLowerCase() === name.toLowerCase());
    if (known) return known;
  }
  for (const words of [given.join(' '), title]) {
    const kind = KINDS.find(([, re]) => re.test(words.toLowerCase()));
    if (kind) return kind[0];
  }
  return given[0]?.slice(0, 60) ?? 'Uncategorized';
}

const PREHEAT = /^(pre-?heat|heat) (the |your |an? )?(oven|grill|broiler)/i;
const NEEDS_OVEN = /\b(bake|baking|roast|oven|broil|grill)\b/i;
const MEANWHILE = /^(meanwhile|in the meantime|at the same time|while\b)/i;

/**
 * When each step starts. Recipe pages don't say which steps overlap, so this
 * only acts on clear signs: "meanwhile", and work that can go on while the
 * oven heats. `from` is the paragraph a step was in: what follows a
 * "meanwhile" in the same paragraph carries on from it. Keys count from 1.
 */
export function guessStarts(steps: { text: string; from: number }[]): Starts[] {
  let heating = false;
  let aside = -1;
  return steps.map(({ text, from }, i) => {
    let starts: Starts = 'after';
    if (i > 0) {
      if (MEANWHILE.test(text)) {
        starts = 'with';
        heating = false;
        aside = from;
      } else if (aside === from) {
        starts = i; // Straight after the step before.
      } else if (heating) {
        const first = PREHEAT.test(steps[i - 1].text);
        if (NEEDS_OVEN.test(text)) heating = false;
        else starts = first ? 'with' : i;
      }
    }
    // A step that does more than heat the oven has to be finished first.
    if (PREHEAT.test(text) && linesOf(text).length === 1) heating = true;
    return starts;
  });
}
