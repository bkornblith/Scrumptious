import type { Ingredient } from './types';

const GLYPHS: Record<string, string> = {
  '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6',
};
const GLYPH_RE = new RegExp(`[${Object.keys(GLYPHS).join('')}]`, 'g');

const METRIC = /^(g|kg|ml|cl|dl|l)$/;
const spellings = (units: Record<string, string>) =>
  Object.fromEntries(Object.entries(units).flatMap(([unit, others]) => [unit, ...others.split(' ')].map((name) => [name, unit])));

/** Units that measure, by every spelling recipes use. */
const MEASURES: Record<string, string> = {
  ...spellings({
    cup: 'cups c', tbsp: 'tbsps tbs tablespoon tablespoons', tsp: 'tsps teaspoon teaspoons',
    g: 'gr gram grams gramme grammes', kg: 'kgs kilogram kilograms kilo kilos',
    ml: 'mls milliliter milliliters millilitre millilitres', cl: 'centiliter centiliters centilitre centilitres', dl: 'deciliter deciliters decilitre decilitres', l: 'liter liters litre litres',
    oz: 'ounce ounces', lb: 'lbs pound pounds', pint: 'pints pt', quart: 'quarts qt',
  }),
  'fl oz': 'fl oz', 'fl. oz': 'fl oz',
};
/** Units that count: cloves of garlic, cans of tomatoes. */
const COUNTS = spellings({
  clove: 'cloves', slice: 'slices', sprig: 'sprigs', stick: 'sticks', stalk: 'stalks', head: 'heads', bunch: 'bunches', pinch: 'pinches', dash: 'dashes', handful: 'handfuls',
  can: 'cans', tin: 'tins', jar: 'jars', package: 'packages', packet: 'packets', piece: 'pieces',
});
const PLURALS = Object.fromEntries(
  [...Object.entries(COUNTS), ['cups', 'cup'], ['pints', 'pint'], ['quarts', 'quart']].filter(([name, unit]) => name !== unit).map(([name, unit]) => [unit, name]),
);
/** What the recipe form suggests. */
export const UNIT_NAMES = [...new Set([...Object.values(MEASURES), ...Object.values(COUNTS)])];

const known = (word: string, units: Record<string, string>): string | undefined => {
  const plain = word.trim().replace(/\.$/, '');
  return units === MEASURES && plain === 'T' ? 'tbsp' : units[plain.toLowerCase()];
};
export const measureOf = (word: string) => known(word, MEASURES);
export const unitOf = (word: string) => measureOf(word) ?? known(word, COUNTS);

export const NUMBER = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+)`;
export const RANGE = String.raw`(${NUMBER})(?:\s*(?:-|–|—|to|or)\s*(${NUMBER}))?`;

/** Writes ½ as 1/2 so there is one spelling of a fraction to read. */
export const plainFractions = (text: string) =>
  text.replace(GLYPH_RE, (c) => ` ${GLYPHS[c]}`).replace(/⁄/g, '/').replace(/\s+/g, ' ').trim();

const toNumber = (text: string) =>
  text.split(/\s+/).reduce((sum, part) => {
    const [top, bottom] = part.split('/').map(Number);
    return sum + (bottom === undefined ? top : top / bottom);
  }, 0);

export type Quantity = Pick<Ingredient, 'amount' | 'max'>;

export function quantity(low: unknown, high?: unknown): Quantity {
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
  if (!valid(low)) return { amount: null };
  return valid(high) && high > low ? { amount: low, max: high } : { amount: low };
}

/** Reads the number, or range, that a text starts with, and what follows it. */
export function readQuantity(text: string): (Quantity & { rest: string }) | null {
  const m = text.match(new RegExp(`^${RANGE}\\s*(.*)$`));
  // "1,5" and "2%" are not amounts this can read.
  if (!m || /^[,.\d/%°-]/.test(m[3])) return null;
  const found = quantity(toNumber(m[1]), m[2] ? toNumber(m[2]) : undefined);
  return found.amount === null ? null : { ...found, rest: m[3] };
}

const FRACTIONS: [number, string][] = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];

/** The nearest amount a kitchen can measure, and how far off it is. */
function kitchenFraction(q: number): { text: string; off: number } {
  const whole = Math.floor(q);
  const rest = q - whole;
  const nearest = FRACTIONS.reduce((a, b) => (Math.abs(b[0] - rest) < Math.abs(a[0] - rest) ? b : a));
  return { text: `${whole + Math.floor(nearest[0]) || ''}${nearest[1]}` || '⅛', off: Math.abs(nearest[0] - rest) };
}

/** Amounts from the recipe are shown exactly; ones worked out for other servings are rounded to something measurable. */
function number(q: number, unit: string, exact: boolean): string {
  const decimal = String(Math.round(q * 1000) / 1000);
  if (METRIC.test(unit)) {
    if (exact) return decimal;
    if (unit === 'g' || unit === 'ml') return String(q >= 50 ? Math.round(q / 5) * 5 : Math.max(1, Math.round(q)));
    return String(Math.round(q * 100) / 100);
  }
  const { text, off } = kitchenFraction(q);
  return exact && off > 0.005 ? decimal : text;
}

export function amountText({ amount, max }: Quantity, unit = '', scale = 1): string {
  if (amount === null) return '';
  const from = number(amount * scale, unit, scale === 1);
  const to = max === undefined ? from : number(max * scale, unit, scale === 1);
  return from === to ? from : `${from}–${to}`;
}

function measured(q: Quantity, unit: string, scale: number): string {
  const many = (q.max ?? q.amount ?? 0) * scale > 1.05;
  return `${amountText(q, unit, scale)} ${many ? (PLURALS[unit] ?? unit) : unit}`.trim();
}

/**
 * An ingredient as shown for some number of servings, in the recipe's own units.
 * The second measure in "1 cup flour (125 g)" scales too, but the size in
 * "2 cans tomatoes (400 g)" doesn't.
 */
export function forServings({ amount, max, unit, name }: Ingredient, scale: number): { amount: string; name: string } {
  const both = scale !== 1 && !!measureOf(unit);
  return {
    amount: measured({ amount, max }, unit, scale),
    name: both
      ? name.replace(/\((?![^()]*\beach\b)([^()]*)\)(?=,|$)/, (paren) =>
          paren.replace(new RegExp(`${RANGE}\\s*(fl\\.? oz|[a-zA-Z]+)\\b`, 'g'), (all, low, high, word) => {
            const second = measureOf(word);
            return second ? measured(quantity(toNumber(low), high ? toNumber(high) : undefined), second, scale) : all;
          }))
      : name,
  };
}

const mainName = (i: { name: string }) =>
  i.name.split(',')[0].toLowerCase().replace(/\([^)]*\)/g, '').replace(/ (cloves|leaves|sprigs|extract)$/, '').trim();

/** The ingredients a step mentions, so cooking can show them beside it. */
export function ingredientsIn<T extends { name: string }>(step: string, list: T[]): T[] {
  let text = ` ${step.toLowerCase()} `;
  const hits = new Set<T>();
  const find = (word: string) => {
    if (word.length < 3) return null;
    const re = new RegExp(`\\b${word.replace(/s$/, '').replace(/[^a-z ]/g, '.')}(?:e?s)?\\b`, 'g');
    return re.test(text) ? re : null;
  };
  const longestFirst = [...list].sort((a, b) => mainName(b).length - mainName(a).length);
  for (const i of longestFirst) {
    const re = find(mainName(i));
    if (re) {
      hits.add(i);
      text = text.replace(re, ' ');
    }
  }
  for (const i of longestFirst) {
    if (!hits.has(i) && find(mainName(i).split(' ').pop() ?? '')) hits.add(i);
  }
  return list.filter((i) => hits.has(i));
}
