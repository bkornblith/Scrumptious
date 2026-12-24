import type { Ingredient } from './types';

export type UnitMode = 'written' | 'cups' | 'grams';

const GLYPHS: Record<string, string> = {
  '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅕': '1/5', '⅖': '2/5', '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6',
};
const GLYPH_RE = new RegExp(`[${Object.keys(GLYPHS).join('')}]`, 'g');
const TO_GLYPH = Object.fromEntries(Object.entries(GLYPHS).map(([glyph, plain]) => [plain, glyph]));

const UNITS: Record<string, string> = {};
for (const [unit, names] of Object.entries({
  cup: 'cup cups c',
  tbsp: 'tbsp tbsps tbs tablespoon tablespoons',
  tsp: 'tsp tsps teaspoon teaspoons',
  g: 'g gr gram grams gramme grammes',
  kg: 'kg kgs kilogram kilograms kilo kilos',
  ml: 'ml mls milliliter milliliters millilitre millilitres',
  l: 'l liter liters litre litres',
  oz: 'oz ounce ounces',
  lb: 'lb lbs pound pounds',
  pint: 'pint pints pt',
  quart: 'quart quarts qt',
})) {
  for (const name of names.split(' ')) UNITS[name] = unit;
}
export const unitOf = (word: string): string | undefined => {
  const plain = word.replace(/\.$/, '');
  return plain === 'T' ? 'tbsp' : UNITS[plain.toLowerCase()];
};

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

type Quantity = { low: number; high?: number; unit: string; rest: string };

function read(text: string): Quantity | null {
  const m = text.match(new RegExp(`^${RANGE}\\s*(.*)$`));
  if (!m || /^[,.\d/]/.test(m[3])) return null;
  const low = toNumber(m[1]);
  const high = m[2] ? toNumber(m[2]) : undefined;
  if (!Number.isFinite(low) || (high !== undefined && !Number.isFinite(high))) return null;
  const unit = unitOf(m[3]);
  return { low, high, unit: unit ?? '', rest: unit ? '' : m[3] };
}

const STEPS: [number, string][] = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];

function kitchenFraction(q: number): string {
  let whole = Math.floor(q);
  const rest = q - whole;
  const nearest = STEPS.reduce((a, b) => (Math.abs(b[0] - rest) < Math.abs(a[0] - rest) ? b : a));
  if (nearest[0] === 1) whole += 1;
  return `${whole || ''}${nearest[1]}` || '⅛';
}

function number(q: number, unit: string): string {
  if (unit === 'g' || unit === 'ml') return String(q >= 50 ? Math.round(q / 5) * 5 : Math.max(1, Math.round(q)));
  if (unit === 'kg' || unit === 'l') return String(Math.round(q * 100) / 100);
  return kitchenFraction(q);
}

function write({ low, high, unit, rest }: Quantity): string {
  const from = number(low, unit);
  const to = high === undefined ? from : number(high, unit);
  const count = from === to ? from : `${from}–${to}`;
  const many = (high ?? low) > 1.05;
  const label = unit ? (many && /^(cup|pint|quart)$/.test(unit) ? `${unit}s` : unit) : rest;
  return label.startsWith('-') ? count + label : `${count} ${label}`.trim();
}

// Grams in one US cup; the first match wins. LIQUID is measured in ml instead.
const LIQUID = 'liquid';
const DENSITY: [RegExp, number | typeof LIQUID][] = [
  [/buttermilk/, LIQUID], [/(coconut|almond|rice|oat) milk/, LIQUID], [/(rice|wine|cider) vinegar/, LIQUID],
  [/powdered sugar|icing sugar|confectioners/, 120], [/brown sugar/, 213], [/sugar/, 200],
  [/almond flour|ground almond/, 96], [/flour/, 125], [/cocoa/, 85], [/corn ?starch|cornflour/, 128],
  [/peanut butter|almond butter/, 256], [/butter/, 227], [/honey|syrup|molasses/, 340],
  [/chocolate/, 170], [/chickpea/, 165], [/beans/, 180], [/lentil/, 192], [/rice/, 185], [/quinoa/, 170],
  [/oats/, 90], [/breadcrumbs|panko/, 60], [/parmesan/, 100], [/cheddar|mozzarella|cheese/, 113],
  [/walnut|pecan|almond|cashew|peanut/, 120], [/berries/, 140], [/parsley|cilantro|basil/, 40], [/yogh?urt/, 245],
  [/milk|water|stock|broth|oil|juice|cream|vinegar|wine|crushed tomatoes|canned tomatoes/, LIQUID],
];
const densityOf = (name: string) => DENSITY.find(([re]) => re.test(name.toLowerCase()))?.[1];

const times = (q: Quantity, factor: number, unit = q.unit): Quantity => ({
  ...q, unit, low: q.low * factor, high: q.high === undefined ? undefined : q.high * factor,
});

const METRIC = /^(g|kg|ml|l)$/;

function toMetric(q: Quantity, name: string): Quantity {
  const density = densityOf(name);
  switch (q.unit) {
    case 'cup':
      return !density ? q : density === LIQUID ? times(q, 240, 'ml') : times(q, density, 'g');
    case 'oz': return times(q, 28.35, 'g');
    case 'lb': return times(q, 453.6, 'g');
    case 'pint': return times(q, 473, 'ml');
    case 'quart': return times(q, 946, 'ml');
    default: return q;
  }
}

function toCups(q: Quantity, name: string): Quantity {
  if (!METRIC.test(q.unit)) return q;
  const base = q.unit === 'kg' ? times(q, 1000, 'g') : q.unit === 'l' ? times(q, 1000, 'ml') : q;
  const density = densityOf(name);
  if (base.unit === 'g' && !density) return base.low / 28.35 >= 16 ? times(base, 1 / 453.6, 'lb') : times(base, 1 / 28.35, 'oz');
  const perCup = base.unit === 'ml' || density === LIQUID || !density ? 240 : density;
  const cups = base.low / perCup;
  const tidy = [1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4].some((f) => Math.abs(cups / f - 1) < 0.06);
  if (cups >= 0.95 || tidy) return times(base, 1 / perCup, 'cup');
  return cups * 16 >= 1 ? times(base, 16 / perCup, 'tbsp') : times(base, 48 / perCup, 'tsp');
}

/**
 * An ingredient's amount, scaled to the servings and shown in the units asked
 * for. Text that isn't a quantity ("a pinch") comes back unchanged.
 */
export function amountFor({ amount, name }: Ingredient, scale: number, mode: UnitMode): string {
  const text = plainFractions(amount);
  if (mode === 'written' && scale === 1) {
    return text.replace(/(?:(\d+) )?\b(\d\/\d)\b/g, (all, whole = '', f) => (TO_GLYPH[f] ? whole + TO_GLYPH[f] : all));
  }

  const parts = text.split(/\s+(?:plus|\+)\s+/);
  if (parts.length > 1) return parts.map((part) => amountFor({ amount: part, name }, scale, mode)).join(' + ');

  // "1 cup (125 g)" gives the same amount twice; a weight from the recipe beats one worked out here.
  const pair = text.match(/^(.*?)\s*\(([^()]*)\)$/);
  const second = pair && read(pair[2]);
  const both = pair && second?.unit ? { first: read(pair[1]), second } : null;
  const scaled = (q: Quantity) => times(q, scale);

  if (both?.first) {
    const { first } = both;
    if (mode === 'written') return `${write(scaled(first))} (${write(scaled(both.second))})`;
    const wantMetric = mode === 'grams';
    const pick = [first, both.second].find((q) => METRIC.test(q.unit) === wantMetric) ?? first;
    return write(wantMetric ? toMetric(scaled(pick), name) : toCups(scaled(pick), name));
  }

  const q = read(text);
  if (!q) return amount;
  const result = scaled(q);
  return write(mode === 'grams' ? toMetric(result, name) : mode === 'cups' ? toCups(result, name) : result);
}

const mainName = (i: Ingredient) =>
  i.name.split(',')[0].toLowerCase().replace(/\([^)]*\)/g, '').replace(/ (cloves|leaves|sprigs|extract)$/, '').trim();

/** The ingredients a step mentions, so cooking can show them beside it. */
export function ingredientsIn(step: string, list: Ingredient[]): Ingredient[] {
  let text = ` ${step.toLowerCase()} `;
  const hits = new Set<Ingredient>();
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
