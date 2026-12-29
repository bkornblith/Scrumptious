import { forServings, inUnit, measureFor, measureOf, plainFractions, quantity, toNumber, UNIT_WORDS, unitOf, writeMeasure } from './amounts';
import { isWater, shopName } from './groceries';
import type { Ingredient, Measurements } from './types';

/** A step as it is shown: its sentence, and the amounts it needs that the sentence doesn't say. */
export type StepAmounts = { text: string; amounts: string[] };

/** Where a step names an ingredient. */
type Place = { at: number; end: number };

// ---- Which ingredients a step names ----

/** Words that end an amount: in "bake 5 minutes with the butter", 5 isn't about the butter. */
const APART = 'and|or|with|in|into|to|then|until|for|on|onto|over|from|at|by|inch|inches|cm|mm|minutes?|mins?|hours?|hrs?|seconds?|secs?|days?|degrees?|times|batch(?:es)?|layers?|people|servings?|each|per|a|an|is|are|of';

/** Words that don't tell one ingredient from another: "granulated sugar" is "the sugar" in the steps. */
const PLAIN = /^(granulated|white|caster|superfine|kosher|sea|table|fine|coarse|flaky|diamond|crystal|unsalted|salted|chilled|whole|cold|warm|hot|melted|softened|all-purpose|plain|unbleached|large|medium|small|mini|baby|fresh|freshly|dried|grated|shredded|ripe|raw|uncooked|cooked|boneless|skinless|skin-on|bone-in|extra-virgin|virgin|unsweetened|sweetened|organic|good-quality|lean|thick|thin)$/;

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
  if (!/^\p{L}[\p{L}'’ -]{2,}$/u.test(name)) return null;
  const stem = name.replace(/ies$/, 'y').replace(/(o|sh|ch|x)es$/, '$1').replace(/([^s])s$/, '$1');
  const safe = stem.replace(/[^\p{L} ]/gu, '.');
  return new RegExp(`(?<![\\p{L}])${/[^aeiou]y$/.test(safe) ? `${safe.slice(0, -1)}(?:y|ies)` : `${safe}(?:e?s)?`}(?![\\p{L}])`, 'giu');
}

/** Words that look like an ingredient but aren't it being used. */
function isUse(step: string, { at, end }: Place, name: string): boolean {
  const before = step.slice(0, at).toLowerCase();
  const word = step.slice(at, end).toLowerCase();
  const after = step.slice(end).toLowerCase();
  // "The butter and honey mixture" was made in an earlier step.
  if (/^(?:\s*(?:,|and|&|-|–)\s*[\p{L}]+){0,2}[\s-]+mix(?:ture)?\b/u.test(after)) return false;
  // Nor is "the mango hot sauce" the mango, "almond milk" the almonds, or "peanut butter" the butter.
  if (new RegExp(`^[\\s-]+(?:(?!(?:${APART})\\b)\\p{L}+\\s+)?(?:sauce|filling|batter|dressing|glaze|marinade)\\b`, 'u').test(after)) return false;
  if (/^\s+(?:milk|butter|oil|flour|ice cream|broth|stock|powder|cream)\b/.test(after)) return false;
  const kind = before.match(/\b(powdered|icing|confectioners['’]?|brown|peanut|almond|cashew|cocoa|sour|ice|coconut|rice|oat|soy|cream|apple)\s+$/)?.[1];
  if (kind && word !== 'water' && !name.includes(kind)) return false;
  if (/\b(?:not|don['’]t) add (?:the |any )?$/.test(before)) return false;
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
  const names = new Map(list.map((i) => [i, isGroundPepper(mainName(i)) ? ['black pepper', mainName(i)] : [mainName(i)]]));
  // A longer name takes its words, so "coconut milk" isn't also milk.
  for (const name of [...new Set([...names.values()].flat())].sort((a, b) => b.length - a.length)) {
    for (const [i, all] of names) if (all.includes(name)) look(i, name);
    const re = finder(name);
    if (re) text = blank(text, re);
  }
  for (const i of list) {
    const name = mainName(i);
    const short = name.replace(CUT, '');
    const others = OWN_NAME.test(name) ? [] : [short, lastWord(short), lastWord(name), name.match(MEAT)?.[1] ?? ''];
    for (const word of new Set(others)) if (!found.has(i) && word !== name && !MADE.test(word)) look(i, word);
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
  return steps.map((step) => {
    const uses = sections.length < 2 ? [] : sections.filter(Boolean).map((name) => ({ name, ...sectionUse(step, name) }));
    const named = uses.find((u) => u.starts)?.name;
    const others = new Set([...find(step, list.filter((i) => !twice(i))).keys()].map((i) => i.section ?? ''));
    current = named ?? (others.size === 1 ? [...others][0] : current);
    const whole = uses.filter((u) => u.all).map((u) => u.name);

    const now = blank(step, UNTIL);
    const found = settle(step, find(step, list.filter((i) => !twice(i) || (i.section ?? '') === current)), list, before);
    for (const [i, places] of found) {
      const uses = places.filter((p) => {
        if (!before.has(i)) return true;
        // Something that is already in, or more of it than the recipe lists.
        return !now.slice(p.at, p.end).includes('_') && !/\b(?:more|extra|additional)\s+(?:\w+\s+)?$/i.test(step.slice(0, p.at));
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
      else if (!found.has(i) && (whole.includes(section) || (every && section === scope) || (rest && section === (current ?? section) && !before.has(i)))) found.set(i, []);
    }
    for (const i of found.keys()) before.add(i);
    return found;
  });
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

// ---- What to show ----

/**
 * One rule for every step, so any recipe works and nothing is said twice:
 * an amount in the sentence stays there, and follows the servings and the
 * measurements; an ingredient that is named without its amount has it below.
 *
 * "Half the butter" and "the remaining butter" are worked out. When several
 * steps name something without saying how much each takes, the amount is what
 * the recipe takes "in all", so nobody measures it out twice.
 */
export function stepAmounts(steps: string[], ingredients: Ingredient[], scale: number, to: Measurements): StepAmounts[] {
  // Water is often only in the steps, where it has to follow the servings too.
  const water: Ingredient = { amount: null, unit: '', name: 'water' };
  const used = usedIn(steps, ingredients.some(isWater) ? ingredients : [...ingredients, water]);
  const says = steps.map((step, n) => new Map([...used[n]].map(([i, places]) => [i, places.map((p) => said(step, p))])));

  // "Lay 1 tortilla on a plate" isn't how many tortillas the recipe takes: what is counted has to add up.
  for (const i of ingredients) {
    if (i.amount === null) continue;
    if (measureOf(i.unit)) {
      // Nor is "3 mustard seeds" how much of the teaspoon goes in.
      for (const step of says) if (step.has(i)) step.set(i, step.get(i)!.map((s) => (s?.kind === 'amount' && !s.unit ? null : s)));
      continue;
    }
    const all = says.flatMap((step) => step.get(i) ?? []).filter((s) => s !== null);
    const sum = all.reduce((n, s) => n + (s.kind === 'amount' && !measureOf(s.unit) ? s.amount : s.kind === 'share' ? s.share * i.amount! : NaN), 0);
    if (all.some((s) => s.kind === 'rest' || (s.kind === 'amount' && measureOf(s.unit))) || Math.abs(sum - i.amount) < 0.01) continue;
    for (const step of says) if (step.has(i)) step.set(i, step.get(i)!.map((s) => (s?.kind === 'amount' ? null : s)));
  }

  /** How much of each has gone in so far, in its own unit. NaN when that can't be known. */
  const gone = new Map<Ingredient, number>();
  return steps.map((step, n) => {
    const changes: { at: number; end: number; text: string }[] = [];
    const amounts: string[] = [];
    // In the order of the ingredient list, like the list itself.
    for (const i of [...ingredients, water]) {
      const here = says[n].get(i);
      if (!here) continue;
      const parts: number[] = [];
      let told = false;
      for (const [p, s] of here.entries()) {
        const before = gone.get(i) ?? 0;
        if (s?.kind === 'amount') {
          told = true;
          const factor = s.each ? 1 : scale;
          const as = { amount: s.amount, max: s.max, unit: s.unit, name: s.note ? `${mainName(i)} (${s.note})` : mainName(i) };
          const { measure } = measureFor(as, factor, to);
          // What is already right stays as the recipe wrote it.
          if ((factor !== 1 || measure.unit !== s.unit) && !changes.some((c) => c.at < s.end && s.at < c.end)) changes.push({ at: s.at, end: s.end, text: forServings(as, factor, to).amount });
          // "1 egg" becomes "2 eggs".
          const { end } = used[n].get(i)![p];
          if (!s.unit && !s.each && s.amount <= 1 && s.amount * scale > 1.05 && /\p{L}/u.test(step[end - 1]) && !/s$/i.test(step.slice(0, end)) && new RegExp(`^(?:[.,;:)]|$|\\s+(?:${APART})\\b)`, 'i').test(step.slice(end))) {
            changes.push({ at: end, end, text: /(?:o|sh|ch|x)$/i.test(step.slice(0, end)) ? 'es' : 's' });
          }
          gone.set(i, before + (s.each || s.max ? NaN : inUnit(s.amount, s.unit, i.unit) ?? NaN));
        } else if (s && i.amount !== null) {
          const part = s.kind === 'share' ? i.amount * s.share : i.amount - before;
          const known = s.kind === 'share' || (before > 0 && part > i.amount * 0.02);
          if (known && i.max === undefined) parts.push(part);
          gone.set(i, before + (known ? part : NaN));
        }
      }
      if (i.amount === null) continue;
      if (parts.length) {
        const written = parts.map((amount) => writeMeasure({ ...measureFor({ ...i, amount }, scale, to).measure, exact: false }));
        amounts.push(`${written.join(', then ')} ${shopName(measureFor(i, scale, to).name)}`);
      } else if (!told) {
        const { amount, name } = forServings(i, scale, to);
        const shared = !!measureOf(i.unit) && says.filter((step) => step.has(i)).length > 1;
        amounts.push(`${amount} ${shopName(name)}${shared ? ' in all' : ''}`);
      }
    }
    const text = changes.sort((a, b) => b.at - a.at).reduce((t, c) => t.slice(0, c.at) + c.text + t.slice(c.end), step);
    return { text, amounts };
  });
}
