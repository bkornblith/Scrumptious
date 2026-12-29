import { forServings, inUnit, measureFor, measureOf, plainFractions, quantity, toNumber, UNIT_WORDS, unitOf, writeMeasure } from './amounts';
import { aisleOf, isWater, shopName } from './groceries';
import type { Ingredient, Measurements } from './types';

/** A step as it is shown. */
export type StepAmounts = {
  /** As the recipe has it, with the amounts in it for the chosen servings and measurements. */
  plain: string;
  /** The same with the amounts it leaves out put in, for cooking. */
  text: string;
  /** Where the amounts are in `text`, so they stand out. */
  marks: Place[];
};

/** Where a step names an ingredient. */
export type Place = { at: number; end: number };

// ---- Which ingredients a step names ----

/** Words that end an amount: in "bake 5 minutes with the butter", 5 isn't about the butter. */
const APART = 'and|or|with|in|into|to|then|until|for|on|onto|over|from|at|by|inch|inches|cm|mm|minutes?|mins?|hours?|hrs?|seconds?|secs?|days?|degrees?|times|batch(?:es)?|layers?|people|servings?|each|per|a|an|is|are|of';

/** Words that don't tell one ingredient from another: "granulated sugar" is "the sugar" in the steps. */
const PLAIN = /^(granulated|white|caster|superfine|kosher|sea|table|fine|coarse|flaky|diamond|crystal|unsalted|salted|chilled|whole|cold|warm|hot|melted|softened|all-purpose|plain|unbleached|large|medium|small|mini|baby|fresh|freshly|dried|grated|shredded|ripe|raw|uncooked|cooked|boneless|skinless|skin-on|bone-in|extra-virgin|virgin|unsweetened|sweetened|organic|good-quality|lean|thick|thin|extra|extra-large|jumbo|big|tiny|heaping|scant|packed|free-range|pasture-raised|grass-fed|full-fat|low-fat|reduced-fat|nonfat|fat-free|low-sodium|reduced-sodium|good|quality|best)$/;

const fullName = (i: { name: string }) =>
  shopName(i.name).toLowerCase().replace(/\([^)]*\)/g, '').replace(/,/g, ' ').replace(/ (cloves|leaves|sprigs|extract)\s*$/, '').replace(/\s+/g, ' ').trim();
const mainName = (i: { name: string }) => {
  const words = fullName(i).split(' ');
  return words.slice(Math.min(words.length - 1, Math.max(0, words.findIndex((w) => !PLAIN.test(w))))).join(' ');
};

/** "Chicken thighs" are often just "the chicken" in the steps, and "parmesan cheese" just "the parmesan". */
const CUT = / (thighs?|breasts?|drumsticks?|wings?|legs?|tenders|fillets?|filets?|steaks?|chops?|shoulder|loin|tenderloins?|cheese|noodles|florets|wedges|stalks?|cloves?|leaf|leaves|sprigs?|chips|flakes)$/;
/** Words that in a step mean something made along the way: "the sauce" isn't the soy sauce. */
const MADE = /^(sauce|paste|soup|mix|dressing|seasoning|dough|batter|filling|topping|glaze|marinade|blend|spray|half|pieces?)$/;
const SWEET_PEPPER = /\b(bell|red|green|yellow|orange|sweet|banana|jalape.o|chil[ei]|serrano|poblano|hot)\b/;
/** Never called just by their last word: "the onion" isn't the green onions. */
const OWN_NAME = /^(green|spring) onion|^(sour|ice) cream|^cream cheese/;
/** A roast is "the beef" in the steps, but its stock isn't. */
const MEAT = /\b(beef|chicken|pork|lamb|turkey|duck|veal|salmon|tuna|cod)\b(?!.*\b(?:stock|broth|bouillon|powder|fat|sauce|seasoning)\b)/;
const isGroundPepper = (name: string) => /\bpepper(corns?)?$/.test(name) && !SWEET_PEPPER.test(name);

const blank = (text: string, re: RegExp) => text.replace(re, (all) => '_'.repeat(all.length));
const lastWord = (name: string) => name.split(/[\s-]+/).pop() ?? '';

function finder(name: string): RegExp | null {
  if (!/^\p{L}[\p{L}\d'’ -]{2,}$/u.test(name)) return null;
  const stem = name.replace(/\bcornstarch\b/, 'corn starch').replace(/ies$/, 'y').replace(/(o|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1');
  const safe = stem.replace(/[^\p{L}\d ]/gu, '.').replace(/corn starch/, 'corn ?starch');
  return new RegExp(`(?<![\\p{L}])${/[^aeiou]y$/.test(safe) ? `${safe.slice(0, -1)}(?:y|ies)` : `${safe}(?:e?s)?`}(?![\\p{L}])`, 'giu');
}

/** What comes out of the food or leaves the pan: "release all the water" uses none of the recipe's. */
const COMES_OUT = /\b(?:releas(?:e|es|ed|ing)|absorb(?:s|ed|ing)?|evaporat(?:e|es|ed|ing)|discard(?:ing)?|excess|los(?:e|es|ing)|(?:draw|draws|cook|cooks|let|lets|squeeze|squeezing|press|pressing|wring|wringing) (?:out|off)|giv(?:e|es|ing) (?:off|up|out)|get rid of|signs? of|pat(?:ting)? (?:off|away)|drain (?:off|away|out))\s+(?:(?!(?:and|then|into|with|in)\b)[\p{L}]+[\s/]+){0,4}$/u;
const GOES_AWAY = /^(?:\s*\/\s*\p{L}+)?\s+(?:(?:has|have|is|are|will|to|from the)\s+(?:\p{L}+\s+){0,2})?(?:evaporat(?:e|es|ed)|absorbed|released|cook(?:s|ed) (?:off|out|away)|com(?:e|es|ing) out|drain(?:s|ed)? (?:off|away))\b/u;

/** Words that look like an ingredient but aren't it being used. */
function isUse(step: string, { at, end }: Place, name: string): boolean {
  const before = step.slice(0, at).toLowerCase();
  const word = step.slice(at, end).toLowerCase();
  const after = step.slice(end).toLowerCase();
  if (COMES_OUT.test(before) || GOES_AWAY.test(after)) return false;
  // "The butter and honey mixture" was made in an earlier step.
  if (/^(?:\s*(?:,|and|&|-|–)\s*[\p{L}]+){0,2}[\s-]+mix(?:ture)?\b/u.test(after)) return false;
  // Nor is "the mango hot sauce" the mango, "almond milk" the almonds, or "peanut butter" the butter.
  if (new RegExp(`^[\\s-]+(?:(?!(?:${APART})\\b)\\p{L}+\\s+)?(?:sauce|filling|batter|dressing|glaze|marinade)\\b`, 'u').test(after)) return false;
  if (/^\s+(?:milk|butter|oil|flour|ice cream|broth|stock|powder|cream)\b/.test(after)) return false;
  const kind = before.match(/\b(powdered|icing|confectioners['’]?|brown|peanut|almond|cashew|cocoa|sour|ice|coconut|rice|oat|soy|cream|apple)\s+$/)?.[1];
  if (kind && word !== 'water' && !name.includes(kind)) return false;
  if (/\b(?:not|don['’]t) add (?:the |any )?(?:\w+ )?$|\bany (?:\w+ )?$/.test(before)) return false;
  // "Butter a baking dish", "salt the water".
  if (/^(butter|flour|oil|salt|sugar|pepper|water)$/.test(word) && /(?:^|[.;:,!)]\s*|\b(?:and|then|lightly|generously|well)\s+)$/.test(before) && /^(?:\s+and\s+\w+)?\s+(?:an?(?! (?:little|bit|few|third|quarter|half|tablespoon|teaspoon|cup))|the|your|both|each|\d)\b/.test(after)) return false;
  // The pot of water that pasta boils in, and the water it leaves.
  if (word === 'water' && /\b(?:(?:pot|pan|saucepan|bowl|kettle|inch|inches) of (?:\w+ ){0,3}|(?:pasta|cooking|salted|simmering|running) )$/.test(before)) return false;
  if (/^\s+(?:cooking )?water\b/.test(after) && word !== 'water') return false;
  if (/peppers?$/.test(word)) {
    if (isGroundPepper(name)) return !word.endsWith('s') && !SWEET_PEPPER.test(before.slice(-12));
    if (word === 'pepper' && /(?:\bsalt(?:\s*(?:,|and|&))+\s*(?:\w+ ){0,3}|\b(?:black|white|ground|cayenne) )$/.test(before)) return false;
  }
  return true;
}

/** The ingredients a step names, and where. Several can claim one place: "the oil" may be either of two. */
function find<T extends { name: string }>(step: string, list: T[]): Map<T, Place[]> {
  let text = step;
  const found = new Map<T, Place[]>();
  const look = (i: T, name: string) => {
    const re = finder(name);
    const uses = re ? [...text.matchAll(re)].map((m) => ({ at: m.index, end: m.index + m[0].length })).filter((p) => isUse(step, p, fullName(i))) : [];
    if (uses.length) found.set(i, [...(found.get(i) ?? []), ...uses]);
  };
  // Words in front can be left out, whatever they are: "low sodium soy sauce" is also "the soy sauce".
  const names = new Map(list.map((i) => {
    const words = mainName(i).split(' ');
    const shorter = words.slice(1, -1).map((_, n) => words.slice(n + 1).join(' ')).filter((name) => !/^(?:or|and|of|to|for|in|with) /.test(name));
    return [i, [mainName(i), ...shorter, ...(isGroundPepper(mainName(i)) ? ['black pepper'] : [])]];
  }));
  // A longer name takes its words, so "coconut milk" isn't also milk.
  for (const name of [...new Set([...names.values()].flat())].sort((a, b) => b.length - a.length)) {
    for (const [i, all] of names) if (all.includes(name)) look(i, name);
    const re = finder(name);
    if (re) text = blank(text, re);
  }
  for (const i of list) {
    const name = mainName(i);
    const short = name.replace(CUT, '');
    // "Lemons or limes" can be either.
    const either = name.split(' or ').map((one) => lastWord(one.trim()));
    // After "mustard seeds", "the seeds" are those, and not the caraway seeds.
    if (!found.has(i) && [...found.keys()].some((o) => mainName(o) !== name && lastWord(mainName(o)) === lastWord(name) && found.get(o)!.some((p) => step.slice(p.at, p.end).includes(' ')))) continue;
    if (either.length > 1 && !found.has(i)) for (const word of either) if (!MADE.test(word)) look(i, word);
    const others = OWN_NAME.test(name) ? [] : [short, lastWord(short), lastWord(name), name.match(MEAT)?.[1] ?? ''];
    // "Add the beef and cook until the ground beef is brown" names it both ways.
    const alone = (word: string) => !list.some((o) => o !== i && fullName(o).includes(word));
    for (const word of new Set(others)) if ((!found.has(i) || alone(word)) && word !== name && !MADE.test(word)) look(i, word);
  }
  return found;
}

/**
 * Gives each place to one ingredient. A recipe can list salt three times, or two
 * oils, and call them all "the salt" and "the oil". Ingredients are listed about in
 * the order they are used, so it is the one listed closest to the others in the
 * step, or else the first that no step has used yet.
 */
function settle<T extends { name: string }>(step: string, found: Map<T, Place[]>, list: T[], before: Set<T>): Map<T, Place[]> {
  const claims = new Map<number, T[]>();
  for (const [i, places] of found) for (const p of places) claims.set(p.end, [...(claims.get(p.end) ?? []), i]);
  const sure = [...found.keys()].filter((i) => found.get(i)!.some((p) => claims.get(p.end)!.length === 1)).map((i) => list.indexOf(i));
  const result = new Map<T, Place[]>();
  for (const [end, all] of [...claims].sort(([a], [b]) => a - b)) {
    const exact = all.filter((i) => step.slice(0, end).toLowerCase().endsWith(fullName(i)) && fullName(i) !== mainName(i));
    const from = exact.length ? exact : all;
    const away = (i: T) => (sure.length ? Math.min(...sure.map((n) => Math.abs(n - list.indexOf(i)))) : 0);
    const chosen = from.find((i) => result.has(i)) ?? [...from].sort((a, b) => away(a) - away(b) || Number(before.has(a)) - Number(before.has(b)) || (before.has(a) ? list.indexOf(b) - list.indexOf(a) : list.indexOf(a) - list.indexOf(b)))[0];
    result.set(chosen, [...(result.get(chosen) ?? []), found.get(chosen)!.find((p) => p.end === end)!]);
  }
  return result;
}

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

/** Doing something with an ingredient, and not only talking about it. */
const PUTS_TO_USE = /\b(?:add|stir|whisk|mix|combine|melt|heat|chop|slice|dice|mince|cook|fry|saut[eé]|brown|sear|season|pour|sprinkle|toss|fold|beat|cream|place|put|arrange|layer|boil|simmer|drain|rinse|wash|soak|peel|grate|crush|toast|roast|bake|grill|blend|spread|top|garnish|dissolve|warm|whip|squeeze|cut|halve|shred|dust|drizzle|scatter|bring|cover|trim|marinate|coat|rub|crack|separate|sift|process|knead|crumble|quarter|core|steam|poach|brush|line|fill|set|pat|transfer|divide|use|using|make|prepare|stuff|deglaze|lay|lower|dip|dredge)(?:s|ing)?\b/i;

/** "Stir until the oats are coated" is about oats that are already in. */
const UNTIL = /\b(?:until|till|once|when|while)\b[^,.;:]*/gi;
const ALL = /\ball (?:of )?(?:the |your )?ingredients\b(?! (?:are|is|have|come)\b)/i;
/** "Combine the first 4 ingredients", then "add the next 3 ingredients". */
const SOME = /\b(first|next) (\d+|two|three|four|five|six|seven|eight) ingredients\b/i;
const REST = /\b(?:remaining|rest of the|other) ingredients\b/i;

/**
 * The ingredients each step uses. "Sugar" can be in both the crust and the
 * filling, so a step takes it from the section it is working on: the one it
 * names, or the one the rest of its ingredients are from, or that of the step before.
 */
function usedIn<T extends Ingredient>(steps: string[], list: T[]): Map<T, Place[]>[] {
  const sections = [...new Set(list.map((i) => i.section ?? ''))];
  const twice = (i: T) => list.some((other) => other.section !== i.section && mainName(other) === mainName(i));
  const before = new Set<T>();
  let current: string | undefined = sections.length < 2 ? sections[0] : undefined;
  const used = steps.map((step) => {
    const uses = sections.length < 2 ? [] : sections.filter(Boolean).map((name) => ({ name, ...sectionUse(step, name) }));
    const named = uses.find((u) => u.starts)?.name;
    const others = new Set([...find(step, list.filter((i) => !twice(i))).keys()].map((i) => i.section ?? ''));
    current = named ?? (others.size === 1 ? [...others][0] : current);
    const whole = uses.filter((u) => u.all).map((u) => u.name);

    const now = blank(step, UNTIL);
    const heading = step.match(/^[^.:]{0,60}:(?=\s)/)?.[0].length ?? 0;
    const found = settle(step, find(step, list.filter((i) => !twice(i) || (i.section ?? '') === current)), list, before);
    for (const [i, places] of found) {
      const uses = places.filter((p) => {
        // "Cook the onions and garlic:" says what the step is about, not when they go in.
        if (p.at < heading) return false;
        if (!before.has(i)) return true;
        const sentence = step.slice(step.lastIndexOf('. ', p.at) + 1, p.at);
        if (/^\s*serve\b/i.test(sentence) || /\b(?:flakes|streaks|bits|pockets|traces) of (?:the )?$/i.test(sentence)) return false;
        // Something that is already in, or more of it than the recipe lists: "season with more soy sauce, or sugar for extra sweetness".
        if (now.slice(p.at, p.end).includes('_')) return false;
        return said(step, p) !== null || !(/\b(?:more|extra|additional)\b[^.;]*$/i.test(sentence) || /^\s+(?:(?:for|if) (?:extra|more|needed|desired|you like)|to taste|as needed)\b/i.test(step.slice(p.end)));
      });
      if (uses.length) found.set(i, uses);
      else found.delete(i);
    }
    const scope = named ?? (sections.length < 2 ? sections[0] : undefined);
    const except = now.search(/\b(?:except|apart from|but not)\b/i);
    const every = scope !== undefined && ALL.test(now);
    const rest = !every && REST.test(now);
    const some = now.match(SOME);
    const first = some && /next/i.test(some[1]) ? Math.max(-1, ...[...before].map((i) => list.indexOf(i))) + 1 : 0;
    if (some) for (const i of list.slice(first, first + (WORDS[some[2].toLowerCase()] ?? Number(some[2])))) if (!found.has(i)) found.set(i, []);
    for (const i of list) {
      const section = i.section ?? '';
      const left = except >= 0 && found.get(i)?.some((p) => p.at > except);
      if (left) found.delete(i);
      else if ((!found.has(i) || found.get(i)!.every((p) => now[p.at] === '_')) && (whole.includes(section) || (every && section === scope) || (rest && section === (current ?? section) && !before.has(i)))) found.set(i, []);
    }
    for (const i of found.keys()) before.add(i);
    return found;
  });

  for (const i of list) {
    const at = steps.flatMap((_, n) => (used[n].get(i)?.length ? [n] : []));
    if (at.length < 2) continue;
    // Naming something in passing doesn't measure it out when a later step puts it to use.
    const first = at.find((n) => used[n].get(i)!.some((p) => said(steps[n], p) !== null || PUTS_TO_USE.test(steps[n].slice(steps[n].lastIndexOf('. ', p.at) + 1, p.at))));
    for (const n of at) if (first !== undefined && n < first) used[n].delete(i);
    // Water is in every kitchen, so a step can use some that isn't listed. The water listed for a slurry goes in with the rest of the slurry.
    if (!i.section || sections.length < 2 || !isWater(i)) continue;
    const mates = (n: number) => [...used[n].keys()].some((o) => o !== i && o.section === i.section);
    const own = at.find((n) => used[n].has(i) && mates(n));
    for (const n of at) if (own !== undefined && n < own && !mates(n)) used[n].delete(i);
  }
  return used;
}

// ---- How much of them a step says it takes ----

/** What a sentence says beside an ingredient. A share is part of what the recipe lists: "half the butter". */
type Said =
  | { kind: 'amount'; amount: number; max?: number; unit: string; note: string; each: boolean; at: number; end: number }
  | { kind: 'share'; share: number }
  | { kind: 'rest' };

const FRACTION = '[¼-¾⅐-⅞]';
const DIGITS = String.raw`(?:\d+\s*)?${FRACTION}|\d+\s+\d+[\/⁄]\d+|\d+[\/⁄]\d+|\d*\.?\d+`;
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, half: 0.5, 'half a': 0.5, 'half an': 0.5 };
const BETWEEN = `(?:\\s+(?!(?:${APART})\\b)[\\p{L}-]+){0,3}`;
const AMOUNT = new RegExp(
  `(?<![\\p{L}\\d.,/⁄°¼-¾⅐-⅞-])(${DIGITS}|half an?|${Object.keys(WORDS).filter((w) => !w.includes(' ')).join('|')})(?:\\s*(?:-|–|—|to|or)\\s*(${DIGITS}|two|three|four))?` +
  `(?:\\s*(${UNIT_WORDS})\\b\\.?)?(\\s*\\(([^()]*)\\)|\\s*/\\s*(?:${DIGITS})\\s*\\p{L}+)?(\\s+of)?(\\s+(?:the|your))?${BETWEEN}\\s+$`, 'iu');
const SHARES: [RegExp, number][] = [
  [/\b(?:two[- ]thirds)$/i, 2 / 3], [/\b(?:three[- ]quarters|three[- ]fourths)$/i, 3 / 4], [/\b(?:(?:a|one)[- ]third)$/i, 1 / 3], [/\b(?:(?:a|one)[- ](?:quarter|fourth))$/i, 1 / 4], [/\bhalf$/i, 1 / 2],
];
const OF = new RegExp(`(?:\\s+of)?\\s+(?:the|your)${BETWEEN}\\s+$`, 'iu');

const read = (text: string) => WORDS[text.toLowerCase()] ?? toNumber(plainFractions(text));

function said(step: string, { at, end }: Place): Said | null {
  const from = Math.max(step.lastIndexOf('. ', at) + 1, 0);
  const before = step.slice(from, at);
  const after = step.slice(end);
  const of = before.match(OF);
  const share = of && SHARES.find(([re]) => re.test(before.slice(0, of.index)))?.[1];
  if (share) return { kind: 'share', share };

  const each = /\b(?:each|every|per)\b[^.;]*$/i.test(before) || /^[^.,;]{0,20}\b(?:each|per|apiece)\b/i.test(after);
  const m = before.match(AMOUNT);
  if (m && !/\b(?:into|step|steps|about every)\s+$/i.test(before.slice(0, m.index)) && !/^[^.,;]{0,15}\bat a time\b/i.test(after)) {
    const [whole, low, high, unitWord, extra = '', inside = '', isOf, the] = m;
    const unit = unitWord ? unitOf(unitWord) ?? '' : '';
    const amount = read(low);
    // "3/4 of the dressing" and "½ the butter".
    if (!unit && amount < 1 && (isOf || the)) return { kind: 'share', share: amount };
    // "An onion" and "a cup of flour" are amounts; in "a hot pan" there is nothing to count.
    if (amount > 0 && !(/^an?$/i.test(low) && !unit)) {
      const measured = !!measureOf(unit);
      const start = from + m.index!;
      const quantityEnd = whole.length - whole.slice(low.length).replace(new RegExp(`^(?:\\s*(?:-|–|—|to|or)\\s*(?:${DIGITS}|two|three|four))?(?:\\s*(?:${UNIT_WORDS})\\b\\.?)?`, 'iu'), '').length;
      return { kind: 'amount', ...(quantity(amount, high ? read(high) : undefined) as { amount: number; max?: number }), unit, note: measured ? inside : '', each, at: start, end: start + quantityEnd + (measured ? extra.length : 0) };
    }
  }
  // "The butter (2 tbsp)".
  const behind = after.match(new RegExp(`^(\\s*\\(\\s*)(${DIGITS})(?:\\s*(?:-|–|to)\\s*(${DIGITS}))?\\s*(${UNIT_WORDS})\\b`, 'iu'));
  if (behind) return { kind: 'amount', ...(quantity(read(behind[2]), behind[3] ? read(behind[3]) : undefined) as { amount: number; max?: number }), unit: unitOf(behind[4]) ?? '', note: '', each, at: end + behind[1].length, end: end + behind[0].length };
  if (new RegExp(`\\b(?:remaining|rest of(?: the)?)${BETWEEN}\\s+$`, 'iu').test(before)) return { kind: 'rest' };
  return null;
}

// ---- Other names, and groups ----

/** What else steps call things: the ingredient, then the words. Only for ingredients that no step names. */
const ALSO: [RegExp, RegExp][] = [
  [/pasta|noodle|macaroni|spaghetti|penne|rigatoni|linguine|fettuccine|tagliatelle|fusilli|farfalle|orzo|ziti|bucatini|elbows?\b|shells\b|udon|soba|ramen|vermicelli/, /\b(?:pasta|noodles|macaroni|spaghetti)\b/i],
  [/(green|spring) onion|scallion/, /\b(?:scallions?|(?:green|spring) onions?)\b/i],
  [/cilantro|coriander/, /\b(?:cilantro|coriander)\b/i],
  [/zucchini|courgette/, /\b(?:zucchinis?|courgettes?)\b/i],
  [/eggplant|aubergine/, /\b(?:eggplants?|aubergines?)\b/i],
  [/shrimp|prawn/, /\b(?:shrimps?|prawns?)\b/i],
  [/chickpea|garbanzo/, /\b(?:chickpeas|garbanzos?|beans)\b/i],
  [/(powdered|icing|confectioners['’]?) sugar/, /\b(?:powdered|icing|confectioners['’]?) sugar\b/i],
  [/corn ?starch|cornflour/, /\b(?:corn ?starch|cornflour)\b/i],
  [/baking soda|bicarbonate/, /\b(?:baking soda|bicarbonate)\b/i],
  [/stock|broth|bouillon/, /\b(?:stock|broth|bouillon)\b/i],
  [/(bell|red|green|yellow|orange) pepper|capsicum/, /\b(?:peppers|capsicums?)\b/i],
  [/chil[ei]|jalape.o|serrano|habanero|scotch bonnet|poblano/, /\b(?:chil(?:i|e|li)(?:e?s)?|hot peppers?)\b/i],
  [/salmon|cod\b|halibut|tilapia|haddock|trout|snapper|sea bass/, /\bfish\b/i],
  [/beef|pork|lamb|veal|turkey|chicken|sausage|steak|bison|mince/, /\b(?:meat|roast)\b/i],
  [/cheddar|mozzarella|parmesan|parmigiano|pecorino|gruy.re|gouda|feta|provolone|monterey|cheese/, /\bcheeses?\b/i],
  [/lettuce|spinach|kale|arugula|rocket|chard|greens/, /\b(?:greens|salad leaves)\b/i],
  [/almond|walnut|pecan|cashew|peanut|hazelnut|pistachio|macadamia/, /\bnuts\b/i],
  [/bread|baguette|sourdough|ciabatta|brioche|bun|roll\b|rolls\b/, /\b(?:bread|buns|rolls|toasts?)\b/i],
  [/mayo/, /\bmayo(?:nnaise)?\b/i],
  [/berries|strawberr|blueberr|raspberr|blackberr/, /\bberries\b/i],
];
const SPICE = /cumin|paprika|turmeric|cinnamon|nutmeg|cardamom|allspice|\bcloves\b|curry|chil[il]i? (powder|flakes)|cayenne|garam masala|(ground|powdered|dried) |(garlic|onion) powder|pepper flakes|seasoning|oregano|thyme|\bsalt\b|(black|white) pepper/;
const DRY = /flour|sugar|baking (powder|soda)|bicarbonate|\bsalt\b|cocoa|corn ?starch|cornmeal|yeast|\boats\b|semolina|cinnamon|nutmeg|ginger|allspice|cardamom|\bcloves\b|cream of tartar|powder/;
const WET = /milk|buttermilk|\beggs?\b|yolks?|egg whites?|\boil\b|butter\b|vanilla|extract|water|yogh?urt|honey|syrup|molasses|juice|sour cream|\bcream\b|vinegar|sauce|mayo|mustard|wine|stock|broth/;
const HERB = /parsley|cilantro|coriander|basil|\bmint\b|\bdill\b|thyme|rosemary|\bsage\b|oregano|tarragon|chives/;
/** Words in a name that don't say what it is. */
const VAGUE = /^(water|piece|pieces|bunch|inch|style|package|about|such|with|from|your|each|more|plus|juice|zest|seeds?|leaves|leaf|powder|cloves?|sauce|white|black|green|yellow|orange|brown|light|dark|cream|sweet|whole|thick|spicy|other|taste)$/;
/** Words for several ingredients at once. */
const GROUPS: [RegExp, (name: string) => boolean][] = [
  [/\bdry ingredients\b/i, (n) => DRY.test(n)],
  [/\b(?:wet|liquid) ingredients\b|\b(?:the|all) liquids\b/i, (n) => WET.test(n) && !/powder/.test(n)],
  [/\b(?:the|all|dried|ground|remaining) (?:\w+ )?(?:spices|seasonings?)\b/i, (n) => SPICE.test(n)],
  [/\b(?:the|all|fresh|chopped|dried) (?:\w+ )?herbs\b/i, (n) => HERB.test(n)],
  [/\b(?:the|chopped) (?:\S+ ){0,3}(?:vegetables|veggies|veg)\b/i, (n) => aisleOf(n) === 'Produce' && !HERB.test(n) && !/garlic|lemon|lime|ginger/.test(n)],
];

/**
 * The catch: an ingredient that no step names is one the steps call something
 * else. Finds a place for each by another name, or in a group. What is left
 * is for the cook to see, so that nothing goes missing without a word.
 */
function catchRest<T extends Ingredient>(steps: string[], list: T[], used: Map<T, Place[]>[]): T[] {
  const missed = list.filter((i) => i.amount !== null && !used.some((u) => u.has(i)));
  return missed.filter((i) => {
    const name = shopName(i.name).toLowerCase();
    const other = ALSO.filter(([re]) => re.test(name) && !(re.source.startsWith('beef') && /stock|broth|bouillon/.test(name))).map(([, words]) => words);
    // First by any word of its own name: "the wakame" for "dried wakame seaweed".
    const own = fullName(i).split(' ').filter((w) => w.length > 2 && !describes(w, new Set()) && !MADE.test(w) && !VAGUE.test(w) && !list.some((o) => o !== i && finder(w)?.test(o.name))).reverse().flatMap((w) => finder(w) ?? []);
    for (const words of [...own, ...other]) {
      for (const [n, step] of steps.entries()) {
        for (const m of step.matchAll(new RegExp(words.source, 'gi'))) {
          const place = { at: m.index, end: m.index + m[0].length };
          // Not where it is another ingredient's own name.
          const taken = [...used[n].values()].some((places) => places.some((p) => p.at < place.end + 1 && place.at - 1 < p.end));
          if (taken || !isUse(step, place, name)) continue;
          used[n].set(i, [place]);
          return false;
        }
      }
    }
    for (const [n, step] of steps.entries()) {
      if (GROUPS.some(([words, has]) => words.test(blank(step, UNTIL)) && has(name))) {
        used[n].set(i, []);
        return false;
      }
    }
    return true;
  });
}

// ---- What to show ----

/** Things that go in bit by bit, so naming them again usually means more of them. A chicken that comes back is the same one. */
const BIT_BY_BIT = /salt|pepper\b|\boil\b|butter|sugar|flour|water|stock|broth|\bmilk|cream|cheese|parmesan|parmigiano|pecorino|cheddar|mozzarella|honey|syrup|vinegar|juice|sauce|wine|seeds?\b|breadcrumbs|panko|parsley|cilantro|basil|\bmint\b|\bdill\b|chives|cinnamon|cumin|paprika|powder/;
/** Words an amount can follow. After any other, it goes behind the ingredient, in brackets. */
const LEADS = /(?:^|[.,;:!?(—–]|\b(?:and|or|with|in|into|to|over|on|onto|plus|by|then|using|add(?:ing)?|stir(?:ring)?|whisk|mix|combine|melt|heat|chop|slice|dice|mince|cook|fry|sauté|saute|brown|sear|season|pat|together|pour|sprinkle|toss|fold|beat|cream|place|put|arrange|layer|boil|simmer|drain|rinse|wash|soak|peel|grate|crush|toast|roast|bake|grill|blend|spread|top|garnish|dissolve|warm|whip|serve|squeeze|cut|halve|shred|dust|drizzle|scatter|bring|cover|trim|marinate|coat|rub|crack|separate|sift|process|knead|crumble|quarter|core|steam|poach))\s*$/i;
/** Words that belong to the ingredient after them: "the finely chopped onion". */
const describes = (word: string, own: Set<string>) => own.has(word) || PLAIN.test(word) || /^\p{L}{2,}(?:ed|ly)$/u.test(word) || /^(?:beaten|ground|frozen|whole|cut)$/.test(word);
const PIECES = /^\s+(?:cloves?|leaves|leaf|sprigs?|slices|wedges|halves|cubes|chunks|strips|pieces|florets|breasts?|thighs?|drumsticks?|wings?|fillets?|steaks?|chops?|stalks?|sticks?|seeds|flakes|chips|zest|juice|cheese|noodles|yolks?|whites?)\b/i;

/** Getting something ready, which isn't putting it in: "beat the eggs and set aside". */
const PREPARES = /\b(?:cut|chop|slice|dice|mince|beat(?! in)|crack|peel|grate|crush|wash|rinse|soak|drain|trim|marinate|pat|halve|quarter|shred|julienne|core|thaw|separate|devein|debone|whisk)(?:s|ing)?\b/i;
const ASIDE = /\b(?:set|leave|put)\s+(?:\w+\s+){0,2}aside\b|\bmarinat(?:e|ing)\b|\brefrigerate\b/i;
const COOKS = /\b(?:heat|fry|stir-fry|saut[eé]|sear|brown|cook|boil|simmer|bake|roast|grill|toast|steam|poach|braise|wok|pan|skillet|oven)\b/i;
/** Coming back, or having something put on it, isn't going in. */
const RETURNS = /\b(?:return|remove|take out)\b/i;
const UNDER = /\b(?:onto|over|on|around|under|into)\s+(?:(?:the|your)\s+)?(?:[\p{L}]+\s+(?:and|&)\s+(?:the\s+)?)?$/iu;

const sentenceAt = (step: string, { at, end }: Place): [before: string, after: string] => {
  const stop = step.slice(end).search(/[.;!](?:\s|$)/);
  return [step.slice(Math.max(step.lastIndexOf('. ', at), step.lastIndexOf('; ', at)) + 1, at), step.slice(end, stop < 0 ? undefined : end + stop)];
};
const onlyPrepared = (step: string, place: Place) => {
  const [before, after] = sentenceAt(step, place);
  return (PREPARES.test(before) && !COOKS.test(before + after)) || (ASIDE.test(step.slice(place.end)) && !COOKS.test(step));
};
const goesIn = (step: string, place: Place) => {
  const [before, after] = sentenceAt(step, place);
  return PUTS_TO_USE.test(before) && !onlyPrepared(step, place) && !RETURNS.test(before) && !/^\s+back\b/i.test(after) && !UNDER.test(before)
    && !/\b(?:cooked|roasted|toasted|browned|seared|softened|baked|grilled|boiled|drained)\s+$/i.test(before);
};

type Edit = { at: number; end: number; text: string; /** The part of `text` that is an amount. */ from: number; to: number };

/** What something comes in, when that is part of its name. */
const HELD = /\b(?:bunch|head|pkg|package|packet|bag|box|piece|knob|loaf|ball|block|container|bottle|slice)(?:e?s)?\b\.?/;

const plural = (word: string) => /s$/i.test(word);
const pluralOf = (word: string) => (/(?:o|sh|ch|x)$/i.test(word) ? 'es' : 's');
/** Where a name stands by itself, and isn't part of a longer one, it can take an s. */
const endsHere = (rest: string) => new RegExp(`^(?:[.,;:)]|$|\\s+(?:${APART})\\b)`, 'i').test(rest);

/** Puts an amount in the sentence: "the chicken" becomes "2 lb chicken", or "the chicken (2 lb)" where that wouldn't read well. */
function putIn(step: string, { at, end }: Place, i: Ingredient, amount: string, behind: boolean): Edit[] {
  const own = new Set(fullName(i).split(' '));
  let stop = end;
  for (let m; (m = step.slice(stop).match(/^\s+([\p{L}'’-]+)/u)); stop += m[0].length) if (!own.has(m[1].toLowerCase()) && !PIECES.test(m[0])) break;
  const bracket = (words: string): Edit => ({ at: stop, end: stop, text: ` (${words})`, from: 1, to: words.length + 3 });

  // "The chicken" may be four breasts, which "4 chicken" doesn't say, and "the ginger" one piece of it.
  const word = step.slice(at, stop);
  const counted = !i.unit;
  if (counted) {
    const whole = shopName(i.name).toLowerCase().replace(/\s*\([^)]*\)/g, '');
    const held = whole.match(HELD);
    if (held) return [bracket(`${amount} ${whole.slice(0, held.index! + held[0].length)}`)];
    const same = (one: string, other: string) => one === other || !!finder(other)?.test(one);
    const named = lastWord(step.slice(at, end)).toLowerCase();
    const names = (whole.split(' or ').find((one) => one.split(/,? /).some((w) => same(named, w))) ?? whole).split(/,? /);
    const k = names.findIndex((w) => same(named, w));
    const cut = PIECES.test(` ${lastWord(word)}`) && !own.has(lastWord(word).toLowerCase());
    if (k < 0 || cut) return [bracket(`${amount} ${names.join(' ')}`)];
    if (k < names.length - 1 && !same(lastWord(word).toLowerCase(), names.at(-1)!)) return [bracket(`${amount} ${names.slice(k + 1).join(' ')}`)];
  }
  const many = (i.max ?? i.amount ?? 0) > 1 || /^(?:[2-9]|\d\d|1[¼-¾⅐-⅞])/.test(amount);
  const adds = counted && many && !plural(word);
  if (behind || (counted && !many && plural(word)) || (adds && !endsHere(step.slice(stop)))) return [bracket(amount)];

  let start = at;
  for (let m; (m = step.slice(0, start).match(/([\p{L}-]+)(,?)\s+$/u)); start = m.index!) {
    // "Warm milk" at the start of a sentence is something to do.
    if (!describes(m[1].toLowerCase(), own) || (m[2] && !PLAIN.test(m[1].toLowerCase())) || /(?:^|[.;:]\s*)$/.test(step.slice(0, m.index)) || /^(?:add|need|shred|season)ed$/i.test(m[1])) break;
  }
  const article = step.slice(0, start).match(/\b(?:all (?:of )?)?(?:the|your)\s+$/i);
  const from = article ? article.index! : start;
  if (!LEADS.test(step.slice(0, from)) || /\b(?:more|of)\s+$/i.test(step.slice(0, from))) return [bracket(amount)];
  const first = step.slice(start, start + 1);
  const small = from === start && /(?:^|[.!?:]\s*)$/.test(step.slice(0, from)) ? first.toLowerCase() : first;
  return [{ at: from, end: start + 1, text: `${amount} ${small}`, from: 0, to: amount.length }, ...(adds ? [{ at: stop, end: stop, text: pluralOf(word), from: 0, to: 0 }] : [])];
}

/** The sentence with its edits made, and where its amounts then are. */
function write(step: string, edits: Edit[]): { text: string; marks: Place[] } {
  let text = '';
  let done = 0;
  const marks: Place[] = [];
  for (const e of [...edits].sort((a, b) => a.at - b.at || a.end - b.end)) {
    if (e.at < done) continue;
    text += step.slice(done, e.at);
    if (e.to > e.from) marks.push({ at: text.length + e.from, end: text.length + e.to });
    text += e.text;
    done = e.end;
  }
  return { text: text + step.slice(done), marks };
}

/**
 * One rule for every step, so any recipe works and nothing is said twice:
 * an amount in the sentence stays there, and follows the servings and the
 * measurements; an ingredient that is named without its amount has it put in.
 *
 * "Half the butter" and "the remaining butter" are worked out. An ingredient is
 * measured at the first step that names it, and once more where it goes in if it was
 * only cut, beaten or set aside before. Only what goes in bit by bit,
 * such as salt, has what the recipe takes "in all" at every step that does. `left` has the
 * amounts of what no step or tip in `notes` seems to use.
 */
export function stepAmounts(steps: string[], ingredients: Ingredient[], scale: number, to: Measurements, notes: string[] = []): { steps: StepAmounts[]; left: string[] } {
  // Water is often only in the steps, where it has to follow the servings too.
  // And "salt and pepper" on one line are two things in the steps.
  const unlisted = ['water', 'salt', 'pepper'].filter((name) => !ingredients.some((i) => (name === 'water' ? isWater(i) : lastWord(mainName(i)) === name && !/ and /.test(mainName(i)))))
    .map((name): Ingredient => ({ amount: null, unit: '', name }));
  const used = usedIn(steps, [...ingredients, ...unlisted]);
  // A tip can say what something is for: "Prepare a slurry with 1 tsp corn starch".
  const missed = catchRest(steps, ingredients, used).filter((i) => !notes.some((note) => find(note, ingredients).has(i)));
  const named = (i: Ingredient) => {
    const { amount, name } = forServings(i, scale, to);
    return `${amount} ${shopName(name)}`.trim();
  };
  /** What a step says about each place, and whether that is how much of the ingredient goes in. */
  const says = steps.map((step, n) => new Map([...used[n]].map(([i, places]) => [i, places.map((p) => ({ place: p, said: said(step, p), counts: true }))])));

  // "Lay 1 tortilla on a plate" isn't how many tortillas the recipe takes: what is counted has to add up.
  for (const i of ingredients) {
    if (i.amount === null) continue;
    const all = says.flatMap((step) => step.get(i) ?? []).filter((s) => s.said !== null);
    if (measureOf(i.unit)) {
      // Nor is "3 mustard seeds" how much of the teaspoon goes in.
      for (const s of all) if (s.said!.kind === 'amount' && !s.said!.unit) s.counts = false;
      continue;
    }
    const sum = all.reduce((n, { said: s }) => n + (s!.kind === 'amount' && !measureOf(s!.unit) ? s!.amount : s!.kind === 'share' ? s!.share * i.amount! : NaN), 0);
    if (all.some(({ said: s }) => s!.kind === 'rest' || (s!.kind === 'amount' && measureOf(s!.unit))) || Math.abs(sum - i.amount) < 0.01) continue;
    for (const s of all) if (s.said!.kind === 'amount') s.counts = false;
  }

  /** How much of each has gone in so far, in its own unit. NaN when that can't be known. */
  const gone = new Map<Ingredient, number>();
  /** What was measured before, and whether it has only been got ready since. */
  const ready = new Map<Ingredient, boolean>();
  const shown = steps.map((step, n) => {
    const changes: Edit[] = [];
    const puts: Edit[] = [];
    const together: Ingredient[] = [];
    // In the order of the ingredient list, like the list itself.
    for (const i of [...ingredients, ...unlisted]) {
      const here = says[n].get(i);
      if (!here) continue;
      let told = false;
      for (const { place, said: s, counts } of here) {
        if (!counts) continue;
        const before = gone.get(i) ?? 0;
        if (s?.kind === 'amount') {
          told = true;
          const factor = s.each ? 1 : scale;
          const as = { amount: s.amount, max: s.max, unit: s.unit, name: s.note ? `${mainName(i)} (${s.note})` : mainName(i) };
          const { measure } = measureFor(as, factor, to);
          if (changes.some((c) => c.at < s.end && s.at < c.end)) continue;
          // What is already right stays as the recipe wrote it.
          const text = factor !== 1 || measure.unit !== s.unit ? forServings(as, factor, to).amount : step.slice(s.at, s.end);
          changes.push({ at: s.at, end: s.end, text, from: 0, to: text.length });
          // "1 egg" becomes "2 eggs".
          const word = step.slice(place.at, place.end);
          if (!s.unit && !s.each && s.amount <= 1 && s.amount * scale > 1.05 && !plural(word) && endsHere(step.slice(place.end))) changes.push({ at: place.end, end: place.end, text: pluralOf(word), from: 0, to: 0 });
          gone.set(i, before + (s.each || s.max ? NaN : inUnit(s.amount, s.unit, i.unit) ?? NaN));
        } else if (s && i.amount !== null) {
          const part = s.kind === 'share' ? i.amount * s.share : i.amount - before;
          const known = s.kind === 'share' || (before > 0 && part > i.amount * 0.02);
          if (known && i.max === undefined) {
            told = true;
            puts.push(...putIn(step, place, { ...i, unit: i.unit || ' ' }, writeMeasure({ ...measureFor({ ...i, amount: part }, scale, to).measure, exact: false }), true));
          }
          gone.set(i, before + (known ? part : NaN));
        }
      }
      const again = ready.has(i);
      const waiting = ready.get(i) ?? true;
      const entry = waiting ? here.find(({ place }) => goesIn(step, place)) : undefined;
      ready.set(i, waiting && here.length > 0 && !entry && here.every(({ place }) => onlyPrepared(step, place) || (again && !goesIn(step, place))));
      const sofar = gone.get(i) ?? 0;
      if (i.amount === null || told) {
        if (!here.length && !unlisted.includes(i)) together.push(i);
        continue;
      }
      const inBits = !!measureOf(i.unit) && BIT_BY_BIT.test(fullName(i));
      const shared = inBits && says.filter((step) => step.has(i)).length > 1;
      // A part that was measured out before isn't all of it.
      if (again && !shared && !(entry && (sofar === 0 || Math.abs(sofar - i.amount) < i.amount * 0.02))) continue;
      if (!here.length) together.push(i);
      else {
        const { place, said: other } = (again && entry) || here[0];
        const all = shared || other !== null;
        puts.push(...putIn(step, place, i, `${forServings(i, scale, to).amount}${all ? ' in all' : ''}`, all));
      }
    }
    // "The dry ingredients (2 cups flour, 1 tsp salt)": each behind the words that mean it.
    const behind = new Map<number, string[]>();
    for (const i of together) {
      const words = GROUPS.find(([re, has]) => re.test(step) && has(shopName(i.name).toLowerCase()))?.[0] ?? /\bingredients\b/i;
      const phrase = step.match(words);
      const at = phrase ? phrase.index! + phrase[0].length : step.length;
      behind.set(at, [...(behind.get(at) ?? []), named(i)]);
    }
    for (const [at, all] of behind) {
      const words = all.join(', ');
      puts.push({ at, end: at, text: ` (${words})`, from: 1, to: words.length + 3 });
    }
    return { plain: write(step, changes).text, ...write(step, [...changes, ...puts]) };
  });
  return { steps: shown, left: missed.map(named) };
}
