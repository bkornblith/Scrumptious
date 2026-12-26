import type { Ingredient, Measurements } from './types';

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

// Measuring cups come in quarters and thirds.
const CUP_FRACTIONS = FRACTIONS.filter(([n]) => Number.isInteger(n * 4) || Number.isInteger(n * 3));

/** The nearest amount a kitchen can measure, and how far off it is. */
function kitchenFraction(q: number, fractions = FRACTIONS): { text: string; off: number } {
  const whole = Math.floor(q);
  const rest = q - whole;
  const nearest = fractions.reduce((a, b) => (Math.abs(b[0] - rest) < Math.abs(a[0] - rest) ? b : a));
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
  const { text, off } = kitchenFraction(q, unit === 'cup' && !exact && q >= 0.2 ? CUP_FRACTIONS : FRACTIONS);
  if (unit === 'lb' && !exact && off > q * 0.15) return String(Math.round(q * 100) / 100);
  return exact && off > 0.005 ? decimal : text;
}

export function amountText({ amount, max }: Quantity, unit: string, exact = true): string {
  const [from, to] = [amount, max ?? amount].map((n) => (n === null ? '' : number(n, unit, exact)));
  return from === to ? from : `${from}–${to}`;
}

// Grams in one US cup, for the ways things are usually prepared. The first match
// wins, so narrower names come before wider ones. LIQUID is measured in ml.
const LIQUID = 'liquid';
const DENSITY: [RegExp, number | typeof LIQUID][] = [
  [/sugar snap/, 100], [/cream of tartar/, 170], [/milk powder|powdered milk/, 120], [/milk chocolate/, 170], [/condensed milk/, 305],
  [/\b(powder|cubes?|granules)\b.*\b(stock|broth|bouillon)\b|\b(stock|broth|bouillon) (powder|cubes?|granules)/, 110],
  [/\b(stock|broth|bouillon|buttermilk|vinegar|extract|passata|oil|juice|cider|sauce|mirin|sake)\b|(rice|shaoxing) wine/, LIQUID], [/(coconut|almond|rice|oat|soy|soya) (milk|cream|water|oil)/, LIQUID],
  [/powdered sugar|icing sugar|confectioners/, 120], [/brown sugar|muscovado/, 213], [/sugar/, 200],
  [/almond flour|ground almond|almond meal/, 96], [/coconut flour/, 112], [/flour/, 125], [/cocoa|cacao powder/, 85],
  [/corn ?starch|cornflour|potato starch|tapioca/, 128], [/corn ?meal|polenta/, 145], [/semolina/, 167],
  [/(chicken|duck|goose|beef|pork|bacon) (fat|grease)|tallow|dripping|schmaltz/, 205], [/butter ?beans/, 180],
  [/(peanut|almond|cashew|nut) butter|tahini/, 250], [/\bbutter\b|margarine|shortening|\bghee\b|\blard\b/, 227],
  [/honey|syrup|molasses|treacle|\bjams?\b|marmalade/, 330], [/nutella|hazelnut spread/, 300],
  [/chocolate/, 170],
  [/cream cheese/, 230], [/mascarpone|ricotta|cottage cheese|sour cream|cr[eè]me fra[iî]che|yogh?urt|quark/, 240],
  [/parmesan|parmigiano|pecorino|romano|gr[aá]na/, 100], [/feta|goat cheese|blue cheese|paneer/, 140], [/cheese|cheddar|mozzarella|gruy[eè]re|gouda|provolone/, 113],
  [/mayo|mustard|ketchup|\bpesto\b|salsa|hummus|miso/, 240], [/tomato (paste|pur[eé]e)|gochujang|curry paste/, 260],
  [/(crushed|canned|tinned|chopped|diced|plum) tomato/, 240], [/tomato/, 165],
  [/baking (powder|soda)|bicarbonate/, 220], [/yeast/, 150], [/salt/, 290],
  [/powder|cumin|paprika|cinnamon|turmeric|nutmeg|oregano|chil[il]i? flakes|(black|white|ground) pepper|ground (coriander|ginger|cloves|cardamom|allspice)/, 110],
  [/chickpea|garbanzo/, 165], [/green beans|french beans/, 110], [/\bbeans?\b/, 180], [/lentil|split pea/, 192], [/\bpeas\b|edamame/, 145],
  [/cauliflower rice/, 110], [/\brice\b(?! noodle)/, 185], [/quinoa|couscous|bulgur|barley|farro/, 175], [/\boats?\b|oatmeal/, 90],
  [/breadcrumb|bread crumb|panko/, 60], [/macaroni|penne|fusilli|orzo|small pasta/, 110],
  [/desiccated|(shredded|flaked) coconut|coconut flakes/, 85], [/(sesame|chia|poppy|flax|sunflower|pumpkin) seed|pine nut/, 140],
  [/walnut|pecan|almond|cashew|peanut|hazelnut|pistachio|macadamia|\bnuts\b/, 120],
  [/raisin|sultana|currant|cranberr|\bdates\b|dried (apricot|fig|fruit|cherr)/, 145], [/berr(y|ies)|cherries|grapes/, 145],
  [/banana|pumpkin|applesauce|apple sauce/, 230], [/apple|\bpears?\b|peach|mango|pineapple|melon/, 150],
  [/spinach|arugula|rocket|lettuce|salad leaves|mixed greens/, 30], [/kale|chard/, 50], [/parsley|cilantro|coriander|basil|\bmint\b|\bdill\b|chives|herbs/, 40],
  [/mushroom/, 80], [/broccoli|cauliflower|cabbage|bean sprouts/, 90], [/leek|celery|scallion|spring onion|green onion|fennel/, 100],
  [/onion|shallot/, 150], [/garlic/, 136], [/ginger/, 96], [/potato|squash|parsnip|beet/, 140], [/carrot|cucumber|zucchini|courgette|aubergine|eggplant/, 125],
  [/(bell|red|green|yellow) pepper|capsicum/, 150], [/\bcorn\b|sweetcorn/, 165], [/olives|capers/, 135],
  [/\b(milk|water|oil|juice|cream|wine|beer|sauce|coffee|tea|eggs?|egg whites?)\b/, LIQUID],
];
/** Things bought and used by the pound, where cups would mean nothing. */
const BY_WEIGHT = /\b(beef|pork|chicken|turkey|lamb|veal|duck|bacon|ham|sausages?|mince|steaks?|prosciutto|pancetta|chorizo|salami|fish|salmon|tuna|cod|haddock|prawns?|shrimps?|scallops?|mussels|squid|tofu|tempeh|spaghetti|linguine|tagliatelle|fettuccine|noodles?|lasagn[ea]|pasta(?! flour)|dough|pastry(?! flour)|tortillas?|bread(?! ?crumb| flour))\b/;
/** "Chicken powder" and "pasta water" aren't chicken or pasta. */
const MADE_FROM = /\b(stock|broth|bouillon|sauce|water|powder|fat|grease|tallow|dripping|seasoning|rub|spice|paste)\b/;
/** Baking ingredients, the only ones Americans weigh in ounces. */
const BAKING = /\b(flour|sugar(?! snap)|butter(?! ?(beans?|lettuce))|margarine|shortening|lard|chocolate|cocoa|cacao|corn ?starch|corn ?meal|semolina|oats?|oatmeal|yeast|baking (powder|soda)|gelatine?|honey|syrup|molasses|treacle|cream cheese|mascarpone|marzipan|almond paste|fondant|marshmallows?|cand(y|ies)|caramels?|sprinkles|coconut|almonds?|walnuts?|pecans?|hazelnuts?|pistachios?|nuts|raisins?|sultanas?|currants?|(graham )?crackers?|cookies?|biscuits?)\b/;
/** Baking ingredients that come in blocks, so they are weighed and not measured in cups. */
const BLOCK = /\bchocolate\b(?!.*\b(chips?|chunks?|chopped|grated|shavings|spread|syrup|sauce|milk|powder|hazelnut)\b)|(?<!\b(peanut|almond|cashew|nut|seed|sunflower|apple|cookie) )\bbutter\b(?! ?(beans?|lettuce))|margarine|shortening|\blard\b|cream cheese|marzipan|almond paste|fondant/;
const USUAL = 150; // Close enough for most chopped things that aren't listed.

const IN_GRAMS: Record<string, number> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 };
const IN_ML: Record<string, number> = { ml: 1, cl: 10, dl: 100, l: 1000, cup: 240, 'fl oz': 29.57, pint: 480, quart: 960 };

/** Which measurements a unit belongs to. Spoons are used in both. */
const systemOf = (unit: string): Measurements | undefined =>
  METRIC.test(unit) ? 'international' : IN_GRAMS[unit] || IN_ML[unit] ? 'american' : undefined;

export type Measure = Quantity & { unit: string; exact: boolean; /** Worked out from a usual weight, not one known for this ingredient. */ guess?: boolean };

const times = <T extends Quantity>(q: T, factor: number): T =>
  q.amount === null ? q : { ...q, amount: q.amount * factor, ...(q.max !== undefined && { max: q.max * factor }) };
const roundTo = <T extends Quantity>(q: T, part: number): T => {
  const near = (n: number) => Math.max(part, Math.round(n / part) * part);
  return q.amount === null ? q : { ...q, amount: near(q.amount), ...(q.max !== undefined && { max: near(q.max) }) };
};

/** What a weight in a note tells: the size printed on a can, or the weight of each piece. */
type Size = 'label' | 'piece';
export const CONTAINER = /\b(pkgs?|cans?|tins?|jars?|packages?|packets?|packs?|box(es)?|bags?|cartons?|tubs?|bottles?|containers?)\b/i;

function toAmerican(q: Measure, name: string, size?: Size): Measure {
  const plain = name.toLowerCase();
  const grams = IN_GRAMS[q.unit];
  const found = grams ? DENSITY.find(([re]) => re.test(plain))?.[1] : LIQUID;
  if (grams) {
    const ounces = times(q, grams / 28.35);
    const pounds = { ...times(ounces, 1 / 16), unit: 'lb' };
    const inOunces = q.unit === 'oz' ? q : { ...roundTo(ounces, 0.5), unit: 'oz' };
    if (size === 'label') return ounces.amount! >= 15.5 && q.unit !== 'oz' ? pounds : inOunces;
    if (BY_WEIGHT.test(plain) && !MADE_FROM.test(plain)) return pounds;
    // A little butter is easier to measure with a spoon.
    const weighed = size || q.unit === 'oz' ? BAKING.test(plain) : BLOCK.test(plain) && ounces.amount! >= 0.9;
    if (weighed && found !== LIQUID) return inOunces;
    if (size || (q.unit === 'oz' && found !== LIQUID && ounces.amount! >= 4)) return pounds;
  } else if (size) return { ...roundTo(times(q, IN_ML[q.unit] / 29.57), 0.5), unit: 'fl oz' };
  const inCup = found === LIQUID ? 240 : (found ?? USUAL);
  const cups = { ...times(q, (grams ?? IN_ML[q.unit]) / inCup), guess: found === undefined };
  if (cups.amount! >= 0.2) return { ...cups, unit: 'cup' };
  if (cups.amount! * 16 >= 0.9) return { ...roundTo(times(cups, 16), 0.5), unit: 'tbsp' };
  return { ...roundTo(times(cups, 48), 0.25), unit: 'tsp' };
}

function toInternational(q: Measure, name: string): Measure {
  const density = q.unit === 'cup' ? DENSITY.find(([re]) => re.test(name.toLowerCase()))?.[1] : undefined;
  const solid = q.unit === 'cup' && density !== LIQUID;
  const small = solid
    ? { ...times(q, density ?? USUAL), unit: 'g', guess: density === undefined }
    : IN_GRAMS[q.unit] ? { ...times(q, IN_GRAMS[q.unit]), unit: 'g' } : { ...times(q, IN_ML[q.unit]), unit: 'ml' };
  return small.amount! >= 1000 ? { ...times(small, 1 / 1000), unit: small.unit === 'g' ? 'kg' : 'l' } : small;
}

/** `size` keeps weights as weights, for the size of a can or of each piece. */
function convert(q: Measure, name: string, to: Measurements, size?: Size): Measure {
  const from = systemOf(q.unit);
  // American recipes give ounces for everything, so those are looked at too.
  if (q.amount === null || !from || (from === to && q.unit !== 'oz')) return q;
  const result = to === 'american' ? toAmerican(q, name, size) : toInternational(q, name);
  return result === q ? q : { ...result, exact: false };
}

export function writeMeasure(q: Measure): string {
  const many = (q.max ?? q.amount ?? 0) > 1.05;
  return `${q.guess ? '~' : ''}${amountText(q, q.unit, q.exact)} ${many ? (PLURALS[q.unit] ?? q.unit) : q.unit}`.trim();
}

const NOTE = /\s*\(([^()]*)\)(?=,|$)/;
const MEASURE_RE = new RegExp(`${RANGE}[\\s-]*(fl\\.? oz|[a-zA-Z]+)\\b`, 'g');

/**
 * An ingredient as shown for some number of servings, in the chosen measurements.
 * What the recipe itself says always beats a conversion, so "1 cup flour (125 g)"
 * is 1 cup or 125 g. The size in "2 cans tomatoes (400 g)" stays the size of one can.
 */
export function measureFor({ amount, max, unit, name, prep }: Ingredient, scale: number, to: Measurements): { measure: Measure; name: string } {
  const exact = scale === 1;
  // Chopped chocolate goes in a cup, a bar of it doesn't.
  const what = prep ? `${name}, ${prep}` : name;
  const scaled = (q: Quantity, u: string): Measure => ({ ...times(quantity(q.amount, q.max), scale), unit: u, exact });
  const main = scaled({ amount, max }, unit);
  const [whole, note = ''] = name.match(NOTE) ?? [''];
  const measures = [...note.matchAll(MEASURE_RE)].flatMap(([, low, high, word]) => {
    const u = measureOf(word);
    return u ? [{ ...quantity(toNumber(low), high ? toNumber(high) : undefined), unit: u }] : [];
  });
  if (!measures.length) return { measure: convert(main, what, to), name };

  const extra = /^plus\b/i.test(note);
  if (measureOf(unit) && !extra && !/\beach\b/i.test(note)) {
    // The note gives the same amount again.
    const own = systemOf(unit) !== undefined && systemOf(unit) !== to ? measures.find((m) => systemOf(m.unit) === to) : undefined;
    return { measure: convert(own ? scaled(own, own.unit) : main, what, to), name: name.replace(whole, '') };
  }
  const size = extra ? undefined : CONTAINER.test(`${unit} ${name}`) ? 'label' : 'piece';
  const rewritten = note.replace(MEASURE_RE, (all, low, high, word) => {
    const u = measureOf(word);
    if (!u) return all;
    const q = { ...quantity(toNumber(low), high ? toNumber(high) : undefined), unit: u, exact: true };
    const shown = extra ? times({ ...q, exact }, scale) : q;
    const result = convert(shown, what, to, size);
    return result === q ? all : writeMeasure(result);
  });
  return { measure: convert(main, what, to), name: name.replace(whole, ` (${rewritten})`) };
}

/** The same, written out. */
export function forServings(i: Ingredient, scale: number, to: Measurements): { amount: string; name: string } {
  const { measure, name } = measureFor(i, scale, to);
  return { amount: writeMeasure(measure), name };
}

const SPOONS = { tsp: 5, tbsp: 15 };
/** Counted, but never bought whole. */
const LOOSE = ['pinch', 'dash', 'handful'];

/**
 * How much to buy of something several recipes use, taking the upper end of a range.
 * Shops sell whole onions and cans, so what is counted rounds up. Amounts that
 * can't be added, such as cups and grams, stay apart.
 */
export function addUp(measures: Measure[]): Measure[] {
  const known = measures.filter((m) => m.amount !== null);
  const totals: Measure[] = [];
  for (const { amount, max, ...m } of known) {
    const q: Measure = { ...m, amount: max ?? amount };
    const sizes = [IN_GRAMS, { ...IN_ML, ...SPOONS } as Record<string, number>].find((all) => all[q.unit]);
    const at = totals.findIndex((t) => t.unit === q.unit || sizes?.[t.unit]);
    if (at < 0) { totals.push(q); continue; }
    const t = totals[at];
    const unit = sizes && sizes[q.unit] > sizes[t.unit] ? q.unit : t.unit;
    const inUnit = (x: Measure) => (sizes ? (x.amount! * sizes[x.unit]) / sizes[unit] : x.amount!);
    totals[at] = { amount: inUnit(t) + inUnit(q), unit, exact: false, guess: t.guess || q.guess };
  }
  return totals.map((t) => ((!t.unit || COUNTS[t.unit]) && !LOOSE.includes(t.unit) ? { ...t, amount: Math.ceil(t.amount! - 0.01) } : t));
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

/** Whether a step says itself how much of an ingredient it takes: "1 more tbsp water", "half the butter". */
function saysHowMuch(step: string, i: { name: string }): boolean {
  const main = mainName(i);
  return [main, main.split(' ').pop() ?? ''].some((word) => {
    if (word.length < 3) return false;
    const name = word.replace(/s$/, '').replace(/[^a-z ]/g, '.');
    const amount = '(?:[\\d½⅓⅔¼¾⅛⅜⅝⅞]|\\b(?:half|remaining|rest))';
    const time = '(?!\\s*-?\\s*(?:min|hour|hr|sec|day|°|degree))';
    return new RegExp(`${amount}${time}\\s*(?:[a-z.]+\\s+){0,3}${name}(?:e?s)?\\b`).test(step.toLowerCase());
  });
}

type Listed = { name: string; section?: string };

/** What a section is called in the steps: "For the Crust" is "crust". */
const sectionWords = (section: string) =>
  section.toLowerCase().replace(/^(for|to make)\s+/, '').replace(/^the\s+/, '').replace(/\s+ingredients$/, '').replace(/[^\p{L}\p{N} ]/gu, '.');

/** Whether a step starts work on a section, as in "Make the crust:", or uses everything in it. */
function sectionUse(step: string, section: string): { starts: boolean; all: boolean } {
  const name = `${sectionWords(section).replace(/s$/, '')}(?:e?s)?`;
  const has = (pattern: string) => new RegExp(pattern).test(step.toLowerCase());
  const all = has(`\\b${name} ingredients\\b|\\bingredients (?:for|of) (?:the )?${name}\\b`);
  return { all, starts: all || has(`^(?:(?:(?:to )?(?:make|prepare|mix|start|begin)|for)\\b[^.:,]{0,20} )?${name}\\s*[:.]|^(?:to )?(?:make|prepare)\\s+(?:the )?${name}\\b|^for (?:the )?${name}\\b`) };
}

/**
 * The ingredients each step mentions. "Sugar" can be in both the crust and the
 * filling, so a step takes it from the section it is working on: the one it
 * names, or the one the rest of its ingredients are from, or that of the step before.
 */
function mentions<T extends Listed>(steps: string[], list: T[]): T[][] {
  const sections = [...new Set(list.map((i) => i.section ?? ''))];
  if (sections.length < 2) return steps.map((s) => ingredientsIn(s, list));
  const twice = (i: T) => list.some((other) => other.section !== i.section && mainName(other) === mainName(i));
  let current: string | undefined;
  return steps.map((step) => {
    const uses = sections.filter(Boolean).map((name) => ({ name, ...sectionUse(step, name) }));
    const named = uses.find((u) => u.starts)?.name;
    const others = new Set(ingredientsIn(step, list.filter((i) => !twice(i))).map((i) => i.section ?? ''));
    current = named ?? (others.size === 1 ? [...others][0] : current);
    const whole = uses.filter((u) => u.all).map((u) => u.name);
    if (named && /\ball (?:of )?(?:the )?ingredients\b/i.test(step)) whole.push(named);
    const found = ingredientsIn(step, list.filter((i) => !twice(i) || (i.section ?? '') === current));
    return list.filter((i) => found.includes(i) || whole.includes(i.section ?? ''));
  });
}

/**
 * What to show beside each step. The list holds the recipe's totals, so an
 * ingredient appears once, at the first step that uses it, and not at all when
 * the steps themselves divide it up. A step that already names the full amount
 * only needs it repeated when the servings have changed.
 */
export function ingredientsByStep<T extends Listed>(steps: string[], list: T[], scaled: boolean): T[][] {
  const mentioned = mentions(steps, list);
  return mentioned.map((found, at) =>
    found.filter((i) => {
      const uses = steps.filter((_, n) => mentioned[n].includes(i));
      const said = uses.some((s) => saysHowMuch(s, i));
      if (uses.length > 1) return !said && steps.findIndex((_, n) => mentioned[n].includes(i)) === at;
      return scaled || !said;
    }),
  );
}
