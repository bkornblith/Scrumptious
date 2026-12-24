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
UNITS['fl oz'] = UNITS['fl. oz'] = 'fl oz';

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

// Grams in one US cup, for the ways things are usually prepared. The first match
// wins, so narrower names come before wider ones. LIQUID is measured in ml.
const LIQUID = 'liquid';
const DENSITY: [RegExp, number | typeof LIQUID][] = [
  [/sugar snap/, 100], [/cream of tartar/, 170], [/milk powder|powdered milk/, 120], [/milk chocolate/, 170], [/condensed milk/, 305],
  [/\b(stock|broth|bouillon|buttermilk|vinegar|extract|passata)\b/, LIQUID], [/(coconut|almond|rice|oat|soy|soya) (milk|cream|water|oil)/, LIQUID],
  [/powdered sugar|icing sugar|confectioners/, 120], [/brown sugar|muscovado/, 213], [/sugar/, 200],
  [/almond flour|ground almond|almond meal/, 96], [/coconut flour/, 112], [/flour/, 125], [/cocoa|cacao powder/, 85],
  [/corn ?starch|cornflour|potato starch|tapioca/, 128], [/corn ?meal|polenta/, 145], [/semolina/, 167],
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
/** Things people buy and use by weight, where cups would mean nothing. */
const BY_WEIGHT = /\b(beef|pork|chicken|turkey|lamb|veal|duck|bacon|ham|sausages?|mince|steaks?|prosciutto|pancetta|chorizo|salami|fish|salmon|tuna|cod|haddock|prawns?|shrimps?|scallops?|mussels|squid|tofu|tempeh|spaghetti|linguine|tagliatelle|fettuccine|noodles?|lasagn[ea]|pasta|dough|pastry)\b/;
const USUAL = 150; // Close enough for most chopped things that aren't listed.

function densityOf(name: string): { grams: number | typeof LIQUID; sure: boolean; byWeight: boolean } {
  const plain = name.toLowerCase();
  const isLiquid = /\b(stock|broth|bouillon|sauce)\b/.test(plain);
  if (!isLiquid && BY_WEIGHT.test(plain)) return { grams: 140, sure: false, byWeight: true };
  const grams = DENSITY.find(([re]) => re.test(plain))?.[1];
  return { grams: grams ?? USUAL, sure: grams !== undefined, byWeight: false };
}

const times = (q: Quantity, factor: number, unit = q.unit): Quantity => ({
  ...q, unit, low: q.low * factor, high: q.high === undefined ? undefined : q.high * factor,
});

const METRIC = /^(g|kg|ml|l)$/;
const IN_GRAMS: Record<string, number> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6 };
const IN_ML: Record<string, number> = { ml: 1, l: 1000, 'fl oz': 29.57, pint: 480, quart: 960 };

/** Amounts worked out from a typical weight, not one known for this ingredient, are marked with "~". */
const show = (q: Quantity, sure: boolean) => (sure ? '' : '~') + write(q);

function inMetric(q: Quantity, name: string): string {
  if (METRIC.test(q.unit)) return write(q);
  if (IN_GRAMS[q.unit]) return write(times(q, IN_GRAMS[q.unit], 'g'));
  if (IN_ML[q.unit]) return write(times(q, IN_ML[q.unit], 'ml'));
  if (q.unit !== 'cup') return write(q);
  const { grams, sure } = densityOf(name);
  return grams === LIQUID ? write(times(q, 240, 'ml')) : show(times(q, grams, 'g'), sure);
}

const roundTo = (q: Quantity, part: number): Quantity => {
  const near = (n: number) => Math.max(part, Math.round(n / part) * part);
  return { ...q, low: near(q.low), high: q.high === undefined ? undefined : near(q.high) };
};

function inCups(q: Quantity, name: string): string {
  const { grams, sure, byWeight } = densityOf(name);
  const weight = IN_GRAMS[q.unit];
  const volume = IN_ML[q.unit];
  if (!weight && !volume) return write(q);
  if (weight && byWeight) {
    if (!METRIC.test(q.unit)) return write(q);
    const ounces = times(q, weight / 28.35, 'oz');
    return write(ounces.low >= 15.5 ? times(ounces, 1 / 16, 'lb') : roundTo(ounces, 0.5));
  }
  const cups = times(q, volume ? volume / 240 : weight / (grams === LIQUID ? 240 : grams), 'cup');
  const known = sure || !!volume;
  if (cups.low >= 0.22) return show(cups, known);
  if (cups.low * 16 >= 0.9) return show(roundTo(times(cups, 16, 'tbsp'), 0.5), known);
  return show(roundTo(times(cups, 48, 'tsp'), 0.25), known);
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
    return wantMetric ? inMetric(scaled(pick), name) : inCups(scaled(pick), name);
  }

  const q = read(text);
  if (!q) return amount;
  const result = scaled(q);
  return mode === 'grams' ? inMetric(result, name) : mode === 'cups' ? inCups(result, name) : write(result);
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
