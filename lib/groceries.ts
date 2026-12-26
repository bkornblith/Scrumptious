import { addUp, measureFor, writeMeasure, type Measure } from './amounts';
import type { GroceryChange, GroceryItem, Ingredient, Measurements, Recipe } from './types';

/** The list after a change. The server and the browser both use it, so they always agree. */
export function changed(items: GroceryItem[], { put = [], remove = [], done = {} }: GroceryChange): GroceryItem[] {
  const next = new Map(items.filter((i) => !remove.includes(i.id)).map((i) => [i.id, i]));
  // New amounts for something already in the basket leave it there.
  for (const i of put) next.set(i.id, { ...i, done: next.get(i.id)?.done ?? i.done });
  return [...next.values()].map((i) => (Object.hasOwn(done, i.id) ? { ...i, done: done[i.id] } : i));
}

/** An id for each ingredient that stays the same when others are added or moved. */
export function idsFor(recipe: Pick<Recipe, 'id' | 'ingredients'>): string[] {
  const seen = new Map<string, number>();
  return recipe.ingredients.map((i) => {
    const id = `${recipe.id}/${i.section ?? ''}/${i.name}`;
    const times = seen.get(id) ?? 0;
    seen.set(id, times + 1);
    return times ? `${id}/${times + 1}` : id;
  });
}

export function itemFor(recipe: Recipe, at: number, serves: number): GroceryItem {
  const { amount, max, unit, name } = recipe.ingredients[at];
  return { id: idsFor(recipe)[at], recipe: recipe.id, amount, ...(max !== undefined && { max }), unit, name, scale: serves / recipe.serves, done: false };
}

/** Words that describe what comes after them, so "boneless, skinless chicken" isn't cut at its comma. */
const DESCRIBES = /^(boneless|skinless|skin-on|bone-in|fresh|freshly|dried|large|small|medium|ripe|firm|raw|lean|thick|thin|frozen|cold|warm|plain|organic|unsalted|salted|unsweetened|sweetened|reduced-fat|low-fat|full-fat|low-sodium|extra-virgin|good-quality|sweet|dry|crisp|long|short|smoked|uncooked|cooked|peeled|shelled|deveined|all-purpose)$/;

/** What to look for in the shop: "onion, finely diced" is just "onion", but the size of a can stays. */
export function shopName(name: string): string {
  const [first, ...rest] = name.split(/,(?![^(]*\))/);
  if (rest.length && first.toLowerCase().trim().split(/\s+/).every((w) => DESCRIBES.test(w))) return `${first.trim()}, ${shopName(rest.join(',').trim())}`;
  const size = rest.join(',').match(/\([^()]*\d[^()]*\)/)?.[0];
  return `${first.trim()}${size ? ` ${size}` : ''}`;
}

const WATER = /^((ice|ice-cold|cold|cool|warm|lukewarm|hot|boiling|tap|filtered|room[- ]temperature|reserved|pasta|cooking) )*water$/;
/** Nobody shops for water, so adding a whole recipe leaves it out. */
export const isWater = (i: Pick<Ingredient, 'name'>) => WATER.test(shopName(i.name).toLowerCase());

export const AISLES = ['Produce', 'Meat and fish', 'Dairy and eggs', 'Bread', 'Frozen', 'Pantry', 'Other'] as const;
export type Aisle = (typeof AISLES)[number];

/** The first match wins, so "chicken stock" and "butter beans" come before chicken and butter. */
const WHERE: [Aisle, RegExp][] = [
  ['Frozen', /\bfrozen\b|\bice cream\b|puff pastry|\b(filo|phyllo)\b|\bice\b(?! water)/],
  ['Produce', /\b(green|french|runner) beans\b|lettuce|\b(snap|snow) peas\b|squash|\b(lemon|lime|orange)s? (juice|zest|peel|wedges?)\b|\b(juice|zest) of\b|\b(bean )?sprouts\b/],
  ['Pantry', /\b(stock|broth|bouillon|powder|sauce|paste|vinegar|oil|extract|canned|tinned|dried|soup|noodles?|seeds?|seasoning|flakes|syrup|spray)\b|\b(crushed|diced|chopped|plum|sun-dried) tomato|\bground (?!beef|pork|chicken|turkey|lamb|veal|meat|bison)|\b(black|white|cayenne|szechuan|sichuan) pepper|^pepper$|peppercorn|\bsalt\b|\b(peanut|almond|cashew|nut|apple|cocoa) butter\b|butter ?beans|\bcoconut\b|\b(condensed|evaporated) milk\b|cream of tartar|chocolate|bread ?crumbs?|bread flour|panko|\bcrackers?\b/],
  ['Bread', /\b(bread|baguettes?|buns?|rolls?|tortillas?|pitas?|naan|bagels?|ciabatta|sourdough|brioche|focaccia)\b/],
  ['Meat and fish', /\b(beef|pork|chicken|turkey|lamb|veal|duck|bacon|ham|sausages?|mince|steaks?|prosciutto|pancetta|chorizo|salami|pepperoni|bison|fish|salmon|tuna|cod|haddock|halibut|tilapia|trout|prawns?|shrimps?|scallops?|mussels|clams?|crab|lobster|squid|anchov(y|ies)|meatballs?|brisket|ribs)\b/],
  ['Dairy and eggs', /\b(eggs?|yolks?|milk|buttermilk|butter|margarine|ghee|cream|half-and-half|cheese|cheddar|mozzarella|parmesan|parmigiano|pecorino|feta|ricotta|mascarpone|paneer|halloumi|gruy[eè]re|gouda|provolone|brie|cr[eè]me|yogh?urt|kefir|tofu)\b/],
  ['Produce', /onion|shallot|garlic|scallion|\bleeks?\b|\bchives?\b|potato|carrot|celery|cucumber|zucchini|courgette|eggplant|aubergine|tomato|pepper|jalape|chil[il]i?(es|s)?\b|avocado|broccoli|cauliflower|cabbage|spinach|\bkale\b|chard|arugula|rocket|\bgreens\b|mushroom|\bcorn\b|asparagus|beets?\b|radish|turnip|parsnip|fennel|ginger|\bpeas\b|parsley|cilantro|coriander|basil|\bmint\b|\bdill\b|thyme|rosemary|sage\b|oregano|tarragon|lemongrass|herbs?\b|lemon|\blimes?\b|orange|apple|banana|\bpears?\b|peach|plum|mango|pineapple|melon|grape|berr(y|ies)\b|cherr(y|ies)\b|\bfigs?\b|pumpkin|okra|bok choy|artichoke|salad|\bfruit\b|vegetable/],
  ['Pantry', /flour|sugar|\brice\b|pasta|spaghetti|macaroni|penne|linguine|fettuccine|lasagn|orzo|couscous|quinoa|barley|farro|bulgur|\boats?\b|oatmeal|cereal|\bbeans?\b|chickpea|garbanzo|lentil|split pea|honey|molasses|\bjam\b|starch|baking soda|bicarbonate|yeast|gelatin|cornmeal|polenta|vanilla|cinnamon|cumin|paprika|turmeric|nutmeg|cloves?\b|cardamom|allspice|curry|\bbay lea|spice|mustard|ketchup|mayo|pesto|salsa|hummus|tahini|miso|\bolives?\b|capers|pickles?|raisin|\bdates?\b|\bnuts?\b|almond|walnut|pecan|cashew|peanut|pistachio|hazelnut|cocoa|coffee|\btea\b|\bwine\b|\bbeer\b|sriracha|\bmirin\b|\bsake\b/],
];

export function aisleOf(name: string, unit = ''): Aisle {
  const plain = name.toLowerCase();
  const found = WHERE.find(([, re]) => re.test(plain))?.[0] ?? 'Other';
  const tinned = /^(can|tin)$/.test(unit) || (unit === 'jar' && (found === 'Produce' || found === 'Other'));
  return tinned ? 'Pantry' : found;
}

/** One thing to buy, which can be on the list for several recipes. `recipes` has their ids. */
export type GroceryLine = { key: string; name: string; amount: string; aisle: Aisle; done: boolean; ids: string[]; recipes: string[] };

/** "Onions" and "onion" are the same thing to buy. */
const sameThing = (name: string) =>
  name.toLowerCase().replace(/\s+/g, ' ').replace(/(\p{L}+)(?= \(|$)/u, (w) =>
    w.replace(/ies$/, 'y').replace(/(tomato|potato|mango|leaf|radish|peach)es$/, '$1').replace(/([^su])s$/, '$1'));

/** The list as it is shopped from: each thing once, its amounts added up, aisle by aisle. */
export function groceryLines(items: GroceryItem[], to: Measurements): GroceryLine[] {
  const lines = new Map<string, GroceryLine & { measures: Measure[] }>();
  for (const item of items) {
    const { measure, name: full } = measureFor(item, item.scale, to);
    const name = item.recipe ? shopName(full) : item.name;
    const key = sameThing(name);
    const line = lines.get(key) ?? { key, name, amount: '', aisle: aisleOf(name, item.unit), done: true, ids: [], recipes: [], measures: [] };
    line.done &&= item.done;
    line.ids.push(item.id);
    if (item.recipe && !line.recipes.includes(item.recipe)) line.recipes.push(item.recipe);
    line.measures.push(measure);
    lines.set(key, line);
  }
  return [...lines.values()]
    .map(({ measures, ...line }) => ({ ...line, amount: addUp(measures).map(writeMeasure).join(' + ') }))
    .sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle));
}
