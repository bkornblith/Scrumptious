import type { Starts, Step } from '../../types';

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

/** The first length of time a step mentions, in minutes. Of "15 to 20 minutes" it takes 15, so you check early. */
export function minutesIn(text: string): number {
  const plain = text.replace(/½/g, '.5').replace(/\s+\.5/g, '.5');
  const m = plain.match(/(\d*\.?\d+)(?:\s*(?:-|–|—|to|or)\s*\d*\.?\d+)?\s*-?\s*(hours?|hrs?|minutes?|mins?)\b(?:\s*(?:and\s*)?(\d+)\s*(?:minutes?|mins?)\b)?/i);
  if (!m) return 0;
  return Math.round(Number(m[1]) * (/^h/i.test(m[2]) ? 60 : 1) + Number(m[3] ?? 0));
}

const UNATTENDED = /\b(simmer|bake|roast|chill|refrigerate|freeze|rest|rise|proof|prove|marinate|soak|cool|stand|sit|steep|slow[- ]cook|pressure cook|preheat|boil|braise|set aside)/i;
const ATTENDED = /\b(stir(ring)? (constantly|continuously|often|frequently)|stirring|whisking|knead|until combined)\b/i;
const PREHEAT = /^(pre-?heat|heat) (the |your |an? )?(oven|grill|broiler)/i;
const NEEDS_OVEN = /\b(bake|baking|roast|oven|broil|grill)\b/i;
const MEANWHILE = /^(meanwhile|in the meantime|at the same time|while\b)/i;

/**
 * Recipe pages don't say which steps overlap, so this only acts on clear
 * signs: "meanwhile", and work that can go on while the oven heats.
 */
export function guessSteps(steps: { text: string; picture: string }[]): Step[] {
  let heating = false;
  return steps.map(({ text, picture }, i) => {
    const minutes = minutesIn(text);
    let starts: Starts = 'after';
    if (i > 0) {
      if (MEANWHILE.test(text)) {
        starts = 'with';
        heating = false;
      } else if (heating) {
        const first = PREHEAT.test(steps[i - 1].text);
        if (NEEDS_OVEN.test(text)) heating = false;
        else starts = first ? 'with' : i; // Step keys count from 1, so i is the step before.
      }
    }
    if (PREHEAT.test(text) && text.length < 160) heating = true;
    return { key: i + 1, text, minutes, handsOff: minutes > 0 && UNATTENDED.test(text) && !ATTENDED.test(text), starts, picture };
  });
}
