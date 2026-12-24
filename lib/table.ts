import { mainName, mentions } from './amounts';
import { lengthsIn } from './times';
import type { Ingredient, Step } from './types';

/** Something done to everything on its rows. `step` is an index into the recipe's steps. */
type Work = {
  step: number;
  label: string;
  parts: Part[];
  /** What it is in: "skillet". */
  vessel?: string;
  /** Taken out of the way, so what comes next isn't added to it. */
  aside?: boolean;
};
/** An ingredient, by its index, or what has been made from some. */
type Part = number | Work;

export type Cell =
  | { kind: 'ingredient'; ingredient: number }
  | { kind: 'work'; step: number; label: string; rows: number }
  | { kind: 'gap'; rows: number; columns: number };
export type RecipeTable = {
  /** What to do before any ingredient is used, such as heating the oven. Each takes the full width. */
  before: { step: number; label: string }[];
  /** One row for each ingredient. */
  rows: Cell[][];
  columns: number;
};

/** More columns than this can't be taken in at a glance. */
const MAX_COLUMNS = 14;

const VERBS = [
  'add', 'adjust', 'arrange', 'assemble', 'bake', 'baste', 'beat', 'blanch', 'blend', 'blitz', 'boil', 'braise', 'broil', 'brown(?! sugar| rice| butter)', 'brush', 'caramelize', 'char', 'chill', 'chop', 'coat', 'combine', 'cook', 'cool', 'cover', 'crack', 'crumble', 'crush', 'cube', 'cut', 'deglaze', 'dice', 'dip', 'discard', 'dissolve', 'divide', 'drain', 'dredge', 'drizzle', 'drop', 'dust', 'ferment', 'fill', 'flatten', 'flip', 'fold', 'freeze', 'fry', 'garnish', 'glaze', 'grate', 'grill', 'grind', 'heat', 'knead', 'ladle', 'layer', 'marinate', 'mash', 'melt', 'microwave', 'mince', 'mix', 'muddle', 'pat', 'peel', 'pipe', 'poach', 'pour', 'preheat', 'press', 'proof', 'pulse', 'punch down', 'puree', 'purée', 'refrigerate', 'rest', 'return', 'rinse', 'roast', 'roll', 'rub', 'sauté', 'saute', 'scatter', 'score', 'scrape', 'seal', 'sear', 'season', 'serve', 'shake', 'shape', 'shred', 'sift', 'simmer', 'slice', 'smash', 'soak', 'soften', 'spoon', 'spread', 'sprinkle', 'squeeze', 'steam', 'steep', 'stir', 'strain', 'stuff', 'sweat', 'thicken', 'tear', 'toast', 'toss', 'trim', 'turn out', 'warm', 'whip', 'whisk', 'whizz', 'wilt', 'wrap',
];
/** Also things you cook with, so only a verb when something follows them. */
const NOUNS_TOO = ['butter', 'cream', 'flour', 'grease', 'juice', 'line', 'oil', 'salt', 'top', 'zest'];
/** Say little by themselves, so they only show when there is nothing better. */
const WEAK = ['bring', 'get', 'lay', 'leave', 'let', 'make', 'place', 'prepare', 'put', 'reduce', 'remove', 'repeat', 'set', 'take', 'taste', 'tip', 'transfer', 'use'];
const VERB = `(?:${VERBS.join('|')}|(?:${NOUNS_TOO.join('|')})(?= (?:the|a|an|with|together|each|it|and \\w+ (?:the|a)|\\d|butter|sugar)\\b)|${WEAK.join('|')})`;
const ADVERBS = String.raw`(?:(?:\w+ly|now|then|next|finally|meanwhile|slowly|to|or),? )*`;
const COMMANDS = new RegExp(String.raw`(?:^|[,:;(–—]\s*(?:and |then |or )?|\band (?:then )?|\bthen )${ADVERBS}(${VERB})\b( (?:in|into|over|out|together|aside|off|up)\b)?`, 'giu');
const STARTS_WITH_VERB = new RegExp(String.raw`^${ADVERBS}${VERB}\b`, 'iu');
const RESTS = /\b(?:let|leave|allow)\b[^.;]*?\b(rest|cool|rise|sit|stand|soak|chill|dry|drain|proof|steep|thicken|simmer|cook|marinate|ferment|set)\b/gi;
const BOILS = /\bbring\b[^.;]*?\bto (?:a |the )?(?:\w+ )?(boil|simmer)\b/gi;
const HEAT = /\b\d{3} ?(?:°|˚|º|degrees?)(?: ?(?:Fahrenheit|Celsius|[FC])\b)?|\b\d{3} ?[FC]\b/g;

const VESSEL = '(?:bowl|pan|pot|saucepan|skillet|wok|jug|jar|dish|blender|processor|dutch oven|casserole|cooker|mixer|tray|tin|sheet|pitcher|plate|cup|ramekin)s?';
const OWN_VESSEL = new RegExp(String.raw`\b(?:in|into|to|heat|using) (?:an?|another|large|medium|small|the bowl of an?) (?:[\w-]+,? ){0,5}?${VESSEL}\b`, 'i');
const APART = /\b(separate|another|second|clean) (?:[\w-]+ ){0,3}?(bowl|pan|pot|saucepan|skillet|jug|dish)\b|^(meanwhile|while)\b|\bseparately\b/i;
const INTO_THE = new RegExp(String.raw`\b(?:in|to|into|over|on|onto|with) (?:(?:the|this|that|same) )+(?:[\w-]+ ){0,2}?(${VESSEL}|mixture)\b`, 'i');
/** The pans that sauces, onions and meat are cooked in. "The pan" can be any of them. */
const PANS = /pan|skillet|pot|wok|oven|casserole/i;
const SETS_ASIDE = /\bset\b[^.;]*\baside\b|\b(?:transfer|remove|move)\b[^.;]*\bto an? (?:[\w-]+ )*(?:plate|bowl)\b|\bremove\b[^.;]*\bfrom the (?:pan|pot|skillet|wok)\b/i;
const STAYS = new RegExp(String.raw`^${ADVERBS}(?:top|finish|garnish|sprinkle|drizzle|scatter|dust|season|spoon|spread|brush|serve|slice|cut|cover)\b`, 'i');
/** Work on one ingredient before it meets the others. */
const READIES = new RegExp(String.raw`^${ADVERBS}(?:pat|season|rub|marinate|dredge|soak|rinse|peel|chop|slice|dice|grate|drain|boil|cook)\b`, 'i');
const FRIES = /\b(?:cook|fry|sear|brown|saut[eé]|toast)\b/i;
const FAT = /\b(?:oil|butter|ghee|lard|fat)\b/i;
const JOINS = new RegExp(String.raw`^${ADVERBS}(?:add\b|return\b|(?:stir|fold|mix|whisk|beat|toss|pour|blend|rub|squeeze|knead)(?: \w+)? (?:in|over)\b|(?:top|finish|garnish|sprinkle|drizzle|scatter|dust|season|spoon|spread|deglaze)\b)`, 'i');
const FINISHES = /^(?:\w+ly )?(?:assemble|serve)\b|\beverything\b|\b(?:both|two|wet and dry|dry and wet) (?:mixtures|ingredients)\b|\ball (?:of )?the (?:mixtures|components)\b/i;
const READIES_A_DISH = new RegExp(String.raw`(?:^${ADVERBS}|\band )(?:butter|grease|oil|flour|line|spray|dust) (?:an?|the|your|two|three|\d|and|with|or)\b(?!.*\b(?:dough|batter|chicken|over|top)\b).*\b(?:${VESSEL}s?|parchment|mou?lds?|ramekins?|surface)\b`, 'i');
const NOT_NOW = /\b(do not|don[’']t|never) (?:\w+ )?(add|use|put|stir|mix)\b/i;
/** "The remaining butter", "1 tbsp more sugar": another helping, not the one already used. */
const ANOTHER_HELPING = String.raw`\b(remaining|rest of|more|another|additional|extra|leftover|reserved|half|third|some|little|(?:tablespoons?|teaspoons?|tbsp|tsp|cups?|g|ml)(?: of)?)(?: the| of)*(?: \w+){0,2}? `;
const STAPLES = /\b(salt|pepper|oil|water|cooking spray)\b|\b(divided|plus (?:more|extra))\b/i;
const PANTRY = /\b(sugar|flour|butter|milk|cream|eggs?|garlic|honey|vinegar|juice)\b/i;
/** What cooks call the thing they are making. */
const MADE = /\b(dough|batter|sauce|dressing|marinade|filling|crust|base|glaze|icing|frosting|syrup|meringue|topping|custard|roux|vinaigrette|salsa|relish|paste|pesto|gravy|slurry|pie|crumble|streusel|whipped cream|egg wash|cream mixture|yolk mixture|rolls|cake|cakes|meatballs|patties|noodles|pasta|rice)\b/gi;

const GROUPS: [RegExp, RegExp][] = [
  [/\bdry ingredients\b/i, /\b(flour|sugar|salt|baking|cocoa|cinnamon|nutmeg|ginger|cornstarch|yeast|oats|spice|cloves)\b/i],
  [/\bwet ingredients\b/i, /\b(milk|eggs?|oil|butter|vanilla|yogh?urt|buttermilk|water|honey|syrup|juice|cream)\b/i],
  [/\b(spices|seasonings?)\b/i, /\b(salt|(?:black|white|cayenne|ground) pepper|powder|cumin|paprika|coriander|turmeric|cinnamon|nutmeg|cloves|oregano|cayenne|garam masala|cardamom|allspice|chil[il]i flakes)\b/i],
  [/\bherbs\b/i, /\b(parsley|cilantro|basil|thyme|rosemary|oregano|sage|dill|mint|chives|bay lea(?:f|ves)|tarragon)\b/i],
  [/\b(vegetables|veggies|veg)\b/i, /\b(onions?|carrots?|celery|(?:bell|red|green|yellow) peppers?|zucchini|courgettes?|broccoli|mushrooms?|potato(?:es)?|leeks?|peas|cabbage)\b/i],
];
const PEPPERS = /\b(bell|red|green|yellow|orange|chil[il]i?|jalape[nñ]o) peppers?\b/i;
const COUNT: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const mainWord = (name: string) => name.split(',')[0].replace(/\([^)]*\)/g, '').trim().split(' ').at(-1)!.toLowerCase().replace(/(?:es|s)$/, '');

/** Words that don't tell one ingredient from another. */
const PLAIN = /^(fresh|freshly|large|small|medium|unsalted|salted|white|black|brown|red|green|yellow|dark|light|ground|dried|dry|whole|heavy|sweet|hot|cold|warm|extra|virgin|pure|plain|raw|ripe|baking|powder|sauce|oil|stock|broth|juice|extract|vinegar|paste|water|chopped|sliced|diced|minced|grated|crushed|shredded|boneless|skinless|smoked|toasted|cooked|frozen|canned|kosher|table|fine|finely|coarse|cracked|sea|and|the|for|all-purpose|old-fashioned|leaves|cloves|clove|granulated|sugar|flakes|seeds|brewed|strong|very|with|bread|wine|cream|cheese|milk)$/;
const ALSO_IN = /\b(oil|milk|water|extract|sauce|paste|powder|stock|broth|juice|cream|vinegar)\b/;
/** What a recipe calls something other than its name in the list. */
const KINDS: [RegExp, RegExp][] = [
  [/\bpasta\b/i, /\b(spaghetti|penne|linguine|fettuccine|rigatoni|macaroni|tagliatelle|fusilli|orzo|farfalle|bucatini|ziti|shells)\b/i],
  [/\bnoodles\b/i, /\b(soba|udon|ramen|vermicelli|linguine|spaghetti)\b/i],
  [/\b(?:pastry|pie) (?:shell|case|dough)\b/i, /\b(?:pie|pastry) (?:crust|shell|case|dough)\b/i],
  [/\bnuts\b/i, /\b(walnuts?|pecans?|almonds?|hazelnuts?|cashews?|pistachios?)\b/i],
  [/\bmeat\b/i, /\b(beef|pork|lamb|veal|steak|chuck|sausage)\b(?!.*\b(broth|stock)\b)/i],
  [/\bcheeses?\b/i, /\b(pecorino|parmesan|cheddar|mozzarella|gruy[eè]re|gouda|feta|provolone)\b/i],
];

const word = (text: string) => new RegExp(`\\b${escape(text.replace(/s$/, ''))}(?:e?s)?\\b`, 'i');

/** The ingredients a clause names in part: "the chicken" for chicken thighs, "cocoa" for cocoa powder. */
function partlyNamed<T extends { name: string }>(clause: string, list: T[], found: T[]): T[] {
  const text = found.reduce((rest, i) => rest.replace(word(mainName(i)), ' '), clause);
  const wordsOf = (i: T) => mainName(i).split(/[^\p{L}-]+/u).filter((w) => w.length > 2 && !PLAIN.test(w));
  return list.filter((i) => !found.includes(i) && (
    KINDS.some(([kind, member]) => kind.test(text) && member.test(i.name))
    || wordsOf(i).some((w) => word(w).test(text) && !list.some((other) => other !== i && word(w).test(mainName(other)) && (found.includes(other) || ALSO_IN.test(mainName(i)))))
  ));
}

/** A clause without what it says about other moments: "while the rice cooks", "until the butter has melted". */
const hereAndNow = (clause: string) =>
  clause.replace(/^(?:while|once|when|after|before|as soon as)\b[^,]*,\s*/i, '').replace(/\b(?:until|before|so that|making sure)\b[^,;.]*/gi, ' ').replace(/\([^)]*\)/g, ' ');

/** One thing to do at a time: sentences, cut again where they say "then". */
function clausesOf(text: string): string[] {
  return text.split(/(?<=[.!?;][)”"]?)\s+(?=[\p{Lu}\d(“"])|;\s+/u).flatMap((sentence) => {
    const parts: string[] = [];
    for (const part of sentence.split(/,? (?:and )?then (?=\p{Ll})/u)) {
      if (parts.length && !STARTS_WITH_VERB.test(part)) parts[parts.length - 1] += ` then ${part}`;
      else parts.push(part);
    }
    return parts;
  }).map((c) => c.trim()).filter(Boolean);
}

/** "Cook for 10 to 15 minutes until golden" in the fewest words that still say what to do: "cook 10–15 min". */
export function shortLabel(clause: string): { text: string; /** Only says to put or take something. */ weak: boolean } {
  const text = clause.replace(/^[^:.,]{1,40}:\s+/, '').replace(new RegExp(String.raw`^((?:in|on|using|with) an? [^,.;]*?${VESSEL}) (?=\p{Ll})`, 'iu'), '$1, ');
  const found: { at: number; text: string; weak?: boolean; detail?: boolean }[] = [];
  const taken: [number, number][] = [];
  for (const m of text.matchAll(BOILS)) {
    found.push({ at: m.index, text: `bring to a ${m[1].toLowerCase()}` });
    taken.push([m.index, m.index + m[0].length]);
  }
  for (const m of text.matchAll(RESTS)) {
    found.push({ at: m.index, text: m[1].toLowerCase() });
    taken.push([m.index, m.index + m[0].length]);
  }
  for (const m of text.matchAll(COMMANDS)) {
    const at = m.index + m[0].toLowerCase().lastIndexOf(m[1].toLowerCase());
    if (taken.some(([from, to]) => at >= from && at < to)) continue;
    const verb = m[1].toLowerCase();
    const particle = m[2]?.trim().toLowerCase() ?? '';
    // "Fold in" and "pour over" mean something; "cook in" and "heat over" are about the pan.
    const joined = /^(in|over)$/.test(particle) ? /^(add|beat|blend|fold|mix|pour|rub|squeeze|stir|toss|whisk|spread|sprinkle|drizzle)$/.test(verb) : /^(out|together|aside|off|up)$/.test(particle);
    found.push({ at, text: joined ? `${verb} ${particle}` : verb, weak: WEAK.includes(verb) });
  }
  // A time stays on one line.
  for (const t of lengthsIn(text)) {
    if (t.upTo) continue;
    const time = text.slice(t.at, t.end).replace(/\s*(?:-|–|—|\bto\b|\bor\b)\s*(?=[\d½¼¾])/g, '–').replace(/[\s-]*(?:more |additional |full )?minutes?\b/i, ' min').replace(/[\s-]*(?:more |additional |full )?hours?\b/i, ' hr');
    found.push({ at: t.at, text: (time + (/^,? (?:per|each|a|on each) side\b/i.test(text.slice(t.end)) ? ' per side' : '')).replaceAll(' ', '\u00a0'), detail: true });
  }
  for (const m of text.matchAll(HEAT)) found.push({ at: m.index, text: m[0].replace(/ ?degrees? ?(?:Fahrenheit)?/i, '°').replace(/Celsius/i, 'C').trim(), detail: true });
  found.sort((a, b) => a.at - b.at);

  const strong = found.some((f) => !f.weak && !f.detail);
  let label = '';
  const said = new Set<string>();
  for (const f of found) {
    if ((f.weak && strong) || said.has(f.text)) continue;
    said.add(f.text);
    label += label ? `${f.detail ? ' ' : ', '}${f.text}` : f.text;
  }
  return { text: strong || found.some((f) => f.weak) ? label : '', weak: !strong };
}

const firstWords = (text: string) => {
  const words = text.replace(/[.!]+$/, '').split(' ');
  return words.length > 6 ? `${words.slice(0, 6).join(' ')}…` : words.join(' ');
};

const leaves = (part: Part): number[] => (typeof part === 'number' ? [part] : part.parts.flatMap(leaves));
const depth = (part: Part): number => (typeof part === 'number' ? 0 : 1 + Math.max(...part.parts.map(depth)));

/**
 * Lays a recipe out as a table: a row for each ingredient, and to the right of
 * it what is done with it. A cell reaches over all the rows it brings together.
 *
 * The steps are sentences, so what each one works on is read from its words.
 * When they don't say, it goes on with what the step before was making, which
 * keeps the order of the recipe. Returns null when the words leave too much
 * open for a table to be trusted.
 */
export function recipeTable(steps: Step[], ingredients: Pick<Ingredient, 'name' | 'section'>[]): RecipeTable | null {
  const list = ingredients.map((i, index) => ({ ...i, index }));
  const clauses = steps.flatMap((s, step) => clausesOf(s.text).map((text, n) => ({ text, step, n })));
  const mentioned = mentions(clauses.map((c) => hereAndNow(c.text)), list);

  /** What is on the go, in the order it was begun. */
  let going: Work[] = [];
  let current: Work | undefined;
  /** What each thing is called: "the dough". */
  const called = new Map<string, Work>();
  const lastOfStep = new Map<number, Work>();
  const before: RecipeTable['before'] = [];
  const used = new Set<number>();
  const replaceWith = (work: Work) => {
    const old = work.parts.filter((p): p is Work => typeof p !== 'number');
    const at = going.findIndex((w) => old.includes(w));
    going = going.filter((w) => !old.includes(w));
    going.splice(at < 0 ? going.length : at, 0, work);
    for (const names of [called, lastOfStep] as Map<unknown, Work>[]) for (const [name, w] of names) if (old.includes(w)) names.set(name, work);
    current = work;
  };

  clauses.forEach(({ text, step, n }, c) => {
    const { text: label, weak } = shortLabel(text);
    const readies = READIES_A_DISH.test(text) || NOT_NOW.test(text);
    const now = hereAndNow(text);
    const found = [...mentioned[c], ...partlyNamed(now, list, mentioned[c])];
    const seen = readies ? [] : found.filter((i) => {
      // "Sugar" is the sugar in the list, not the powdered sugar.
      const last = mainWord(i.name);
      // "The sauce" is what is being made, not the soy sauce.
      if (/^(sauce|dressing|paste)$/.test(last) && !word(mainName(i)).test(now)) return false;
      if (!word(mainName(i)).test(now) && found.some((other) => other !== i && mainWord(other.name) === last && word(mainName(other)).test(now))) return false;
      // The pepper of "salt and pepper" isn't a bell pepper, and the other way round.
      if (!/\bpeppers?\b/i.test(i.name)) return true;
      const vegetable = PEPPERS.test(i.name);
      return vegetable === PEPPERS.test(now) || (vegetable ? /\bpeppers\b/i : /(?<!bell |red |green |yellow )\bpepper\b/i).test(now);
    });
    const fresh = new Set(seen.filter((i) => !used.has(i.index)).map((i) => i.index));
    if (!readies) {
      const unused = list.filter((i) => !used.has(i.index));
      const first = text.match(/\bfirst (\d+|two|three|four|five|six|seven|eight|nine|ten) ingredients\b/i);
      if (first) list.slice(0, COUNT[first[1].toLowerCase()] ?? Number(first[1])).forEach((i) => !used.has(i.index) && fresh.add(i.index));
      else if (/\b(?:remaining|rest of the|other) ingredients\b|\ball (?:of )?(?:the )?ingredients\b/i.test(text)) {
        const section = current && list[leaves(current)[0]]?.section;
        const same = unused.filter((i) => i.section === section);
        (same.length ? same : unused).forEach((i) => fresh.add(i.index));
      }
      for (const [group, member] of GROUPS) {
        // Once the flour is in, "the dry ingredients" are what it was mixed with.
        if (!group.test(text) || (group === GROUPS[0][0] && list.some((i) => used.has(i.index) && /\bflour\b/i.test(i.name)))) continue;
        const members = unused.filter((i) => member.test(i.name));
        members.filter((i) => i.section === members[0].section).forEach((i) => fresh.add(i.index));
      }
    }

    // What this works on that was made before.
    const on = new Set<Work>();
    const more: string[] = [];
    for (const i of seen) {
      if (!used.has(i.index)) continue;
      const plain = mainWord(i.name);
      const mixture = new RegExp(String.raw`\b${escape(plain)}(?:e?s)?(?:[ -]and[ -]\w+)?[ -]mixture`, 'i').test(text);
      const helping = !mixture && text.match(new RegExp(`${ANOTHER_HELPING}${escape(plain)}`, 'i'));
      if (helping && /remaining|rest|more|another|additional|extra|reserved|leftover/i.test(helping[1])) more.push(plain);
      const from = going.find((w) => leaves(w).includes(i.index))!;
      // "Add the lemon zest and sugar", when the sugar listed went into something else: some more of it.
      const again = fresh.size > 0 && from !== current && !mixture && PANTRY.test(i.name) && !leaves(from).every((l) => GROUPS[0][1].test(list[l].name));
      if (again) more.push(plain);
      else if (mixture || !(helping || STAPLES.test(i.name))) on.add(from);
    }
    const names = [...found.reduce((rest, i) => rest.replace(word(mainName(i)), ' '), now).matchAll(MADE)].map((m) => m[1].toLowerCase());
    for (const name of names) if (called.has(name)) on.add(called.get(name)!);
    const unknown = names.some((name) => !called.has(name)) && /\b(over|on|onto|into|to|with|between)\b/i.test(now);
    const has = (w: Work, member: RegExp) => leaves(w).some((l) => member.test(list[l].name));
    if (/\bdry ingredients\b|\bflour mixture\b/i.test(text) && !fresh.size) {
      const dry = going.find((w) => has(w, /\bflour\b/i));
      if (dry) on.add(dry);
    }
    if (/\b(?:wet|liquid) ingredients\b/i.test(text) && !fresh.size) {
      const wet = going.findLast((w) => has(w, GROUPS[1][1]) && !has(w, /\bflour\b/i));
      if (wet) on.add(wet);
    }

    if (!label && !fresh.size && (lastOfStep.has(step) || clauses[c + 1]?.step === step)) return; // "The dough will be sticky."
    if (!fresh.size && !going.length) {
      before.push({ step, label: text.replace(/[.;,]+$/, '') });
      return;
    }

    const starts = steps[step].starts;
    const sections = new Set([...fresh].map((i) => list[i].section ?? ''));
    const section = sections.size === 1 ? [...sections][0] : '';
    const ofSection = section ? going.filter((w) => leaves(w).some((i) => list[i].section === section)) : [];
    const joins = JOINS.test(text);
    const into = now.match(INTO_THE)?.[1];
    const singular = (vessel: string) => vessel.toLowerCase().replace(/s$/, '');
    const inVessel = (test: (vessel: string) => boolean) => going.findLast((w) => w.vessel !== undefined && test(w.vessel));
    const there = into && (inVessel((v) => v === singular(into)) ?? (PANS.test(into) ? inVessel((v) => PANS.test(v)) : undefined) ?? current);
    const latest = current ?? going.at(-1);
    // Work goes on with what was set aside only when it says so, or finishes it.
    const open = latest?.aside && fresh.size && !STAYS.test(text) ? undefined : latest;
    const hotFat = FRIES.test(now) ? going.find((w) => !on.has(w) && leaves(w).every((i) => FAT.test(list[i].name))) : undefined;
    const newStart = n === 0 && starts === 'with';
    const apart = OWN_VESSEL.test(now) || APART.test(text) || newStart || (section !== '' && !ofSection.length) || (READIES.test(text) && !hotFat);

    if (hotFat && !newStart) on.add(hotFat);
    if (!on.size && fresh.size) {
      if (there && !newStart && !there.aside) on.add(there);
      else if (!joins && ofSection.length && !ofSection.includes(open!)) on.add(ofSection.at(-1)!);
      else if (!joins && apart) { /* Begins something of its own. */ }
      else if (n === 0 && typeof starts === 'number') on.add(lastOfStep.get(steps.findIndex((s) => s.key === starts)) ?? latest!);
      else if (open) on.add(open);
    } else if (!on.size && latest) {
      if (FINISHES.test(text) || (c === clauses.length - 1 && /\bserve\b/i.test(text))) going.forEach((w) => on.add(w));
      else {
        const named = now.match(new RegExp(String.raw`\b(?:the|each) (?:[\w-]+ ){0,2}?(${VESSEL})\b`, 'i'))?.[1];
        on.add((named && inVessel((v) => v === singular(named))) || latest);
        // "Pour over", "add the dressing": the other thing that is ready.
        if ((joins || unknown) && !more.length && !seen.length && going.length > 1) on.add(going.filter((w) => w !== latest).at(-1)!);
      }
    } else if (latest && !hotFat) {
      if (c === clauses.length - 1 && /\bserve\b/i.test(text)) going.forEach((w) => on.add(w));
      if (there) on.add(there);
      else if (joins) on.add(latest);
      else if (unknown && going.length === 2) going.forEach((w) => on.add(w));
    }

    const targets = going.filter((w) => on.has(w));
    const added = more.length ? ` + more ${[...new Set(more)].join(', ')}` : '';
    // "Put" says enough beside what is put in, and nothing without it.
    const said = (label && (!weak || fresh.size) ? label : firstWords(text)) + added;
    const only = targets.length === 1 && !fresh.size ? targets[0] : undefined;
    let work: Work;
    if (only && only.step === step) {
      // Nothing new comes in, so it goes on in the same cell.
      const known = only.label.split(', ');
      const rest = weak ? [] : said.split(', ').filter((s) => !known.includes(s));
      if (rest.length) only.label = [...known, ...rest].join(', ');
      work = only;
      current = only;
    } else {
      work = { step, label: said, parts: [...targets, ...[...fresh].sort((a, b) => a - b)], vessel: targets[0]?.vessel };
      replaceWith(work);
    }
    fresh.forEach((i) => used.add(i));
    work.vessel = now.match(new RegExp(`\\b(?:in|into|to|heat|using|with) [^,.;]*?\\b(${VESSEL})\\b`, 'i'))?.[1] ?? work.vessel;
    if (work.vessel) work.vessel = singular(work.vessel);
    work.aside = SETS_ASIDE.test(text);
    lastOfStep.set(step, work);
    for (const name of names) if (!called.has(name)) called.set(name, work);
  });

  const shown = new Set<number>(before.map((b) => b.step));
  const visit = (part: Part) => {
    if (typeof part === 'number') return;
    shown.add(part.step);
    part.parts.forEach(visit);
  };
  going.forEach(visit);
  const unused = list.filter((i) => !used.has(i.index)).map((i) => i.index);
  const columns = Math.max(0, ...going.map(depth));
  if (
    ingredients.length < 2 || !going.length || columns > MAX_COLUMNS
    || steps.some((_, i) => !shown.has(i))
    || unused.length > Math.max(1, ingredients.length / 5)
    || going.length > 3
  ) return null;

  const rows: Cell[][] = [];
  const gap = (row: number, count: number, width: number) => {
    if (width > 0) rows[row].push({ kind: 'gap', rows: count, columns: width });
  };
  /** Adds a part's rows, and the empty cells that take it up to column `until`. */
  const place = (part: Part) => {
    if (typeof part === 'number') {
      rows.push([{ kind: 'ingredient', ingredient: part }]);
      return;
    }
    const top = rows.length;
    placeAll(part.parts, depth(part));
    rows[top].push({ kind: 'work', step: part.step, label: part.label, rows: rows.length - top });
  };
  const placeAll = (parts: Part[], until: number) => {
    let run = -1;
    parts.forEach((part, i) => {
      const top = rows.length;
      place(part);
      if (typeof part !== 'number') return gap(top, rows.length - top, until - 1 - depth(part));
      // Ingredients that wait for the same thing share one empty cell.
      if (run < 0) run = top;
      if (typeof parts[i + 1] !== 'number') {
        gap(run, rows.length - run, until - 1);
        run = -1;
      }
    });
  };
  placeAll([...going, ...unused], columns + 1);
  return { before, rows, columns };
}
