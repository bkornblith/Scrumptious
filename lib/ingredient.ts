import { CONTAINER, measureOf, NUMBER, plainFractions, readQuantity, unitOf, writeMeasure } from './amounts';
import { aisleOf } from './groceries';
import type { Ingredient } from './types';

const hasMeasure = (text: string) => [...text.matchAll(new RegExp(`${NUMBER}[\\s-]*(fl\\.? oz|[a-zA-Z]+)`, 'g'))].some((m) => measureOf(m[1]));

/** Puts a second measure or a size after what it describes: "flour (125 g), sifted". */
const withNote = (name: string, note: string) => {
  const [, main, rest] = name.match(/^([^,]*)(.*)$/)!;
  return `${main.trim()} (${note.trim()})${rest}`;
};

/** Splits "1 ½ cups flour, sifted" into an amount, a unit and what it is. Nothing the line says is dropped. */
export function splitIngredient(line: string): Ingredient {
  const text = plainFractions(line.replace(/\s+/g, ' ').replace(/^[\s•▢□*·-]+/, ''))
    .replace(/\(\s*\(/g, '(').replace(/\)\s*\)/g, ')').replace(/\s+,/g, ',');
  const whole: Ingredient = { amount: null, unit: '', name: text };

  const vague = text.match(/^(?:an? )?(pinch|dash|handful|splash|drizzle|knob)(?: of)? (.+)$/i);
  if (vague) return { amount: null, unit: vague[1].toLowerCase(), name: vague[2] };

  // "2 x 400g tins tomatoes", "1 (14-ounce) can chickpeas", "400 g can tomatoes"
  const sized = text.match(new RegExp(`^(?:(${NUMBER})\\s*(?:x|×)?\\s+)?(\\()?(${NUMBER}[\\s-]?(?:fl\\.? oz|[a-zA-Z]+)\\.?)\\)?[\\s-]+(cans?|tins?|jars?|packages?|packets?)\\b\\s*(?:of\\s+)?(.+)$`, 'i'));
  if (sized && hasMeasure(sized[3])) {
    return { amount: readQuantity(sized[1] ?? '1')?.amount ?? 1, unit: unitOf(sized[4]) ?? '', name: withNote(sized[5], sized[3]) };
  }

  const start = readQuantity(text);
  if (!start) return whole;
  let { rest } = start;
  const word = rest.match(/^(fl\.? oz|[a-zA-Z]+)\b\.?\s*/i);
  const unit = word && rest.length > word[0].length ? unitOf(word[1]) : undefined;
  const notes: string[] = [];
  if (word && unit) {
    rest = rest.slice(word[0].length);
    if (measureOf(unit)) {
      // Many sites give a second measure: "1 cup (125 g) flour" or "500g/1lb 2oz flour".
      const second = rest.match(/^\(([^()]*)\)\s*/) ?? rest.match(new RegExp(`^/\\s*((?:${NUMBER}\\s*[a-zA-Z]+\\s*)+?)(?=\\s[a-zA-Z(])\\s*`));
      if (second && hasMeasure(second[1])) {
        notes.push(second[1].trim());
        rest = rest.slice(second[0].length);
      }
      const plus = rest.match(new RegExp(`^(?:plus|\\+|and)\\s+(${NUMBER}\\s*([a-zA-Z]+))\\.?\\s+`, 'i'));
      if (plus && measureOf(plus[2])) {
        notes.push(`plus ${plus[1]}`);
        rest = rest.slice(plus[0].length);
      }
    }
  }
  const name = rest.replace(/^of\s+/i, '').trim();
  if (!name) return whole;
  const { amount, max } = start;
  return { amount, ...(max && { max }), unit: unit ?? '', name: notes.length ? withNote(name, notes.join(', ')) : name };
}

const HOW = String.raw`(?:(?:very |extra[- ])?(?:finely|thinly|thickly|roughly|coarsely|lightly|diagonally|well|gently|freshly|thin|thick|fine)[- ]?\s*)`;
const CUT = 'sliced|chopped|minced|diced|cubed|grated|shredded|crumbled|melted|softened|peeled|seeded|deseeded|julienned';
const DONE = `(?:${CUT}|crushed|smashed|cored|pitted|trimmed|halved|quartered|cut|torn|drained|rinsed|washed|scrubbed|shucked|stemmed|deveined|beaten|whisked|whipped|toasted|sifted|packed|thawed|cooled|divided|separated|zested|juiced|mashed|soaked|patted dry|squeezed|husked)`;
/** What the cook does to an ingredient, or must know to use it right. */
const PREP = new RegExp(`^(?:and |then )?(?:${HOW}?${DONE}\\b|(?:at |to )?room[- ]temperature|optional$|ends? cut|warm(?:ed)?$|cold$|chilled$|(?:about )?\\d+\\s*°)`, 'i');
const HAS_PREP = new RegExp(`\\b${DONE}\\b`, 'i');
/** The same in front of the name: "finely chopped fresh parsley". */
const IN_FRONT = new RegExp(`^((?:${HOW}?(?:${CUT}|room[- ]temperature)(?:,? and |, | ))+)(?=\\S)`, 'i');
/** Sold already cut, so the words in front say what to buy. */
const SOLD_CUT = /^(sliced|slivered|shredded|grated)\b.*\b(almonds|olives|cheese|coconut|bread|bacon|ham|turkey|mozzarella|cheddar|parmesan|parmigiano|pecorino|gruy[eè]re)\b|\b(shrimps?|prawns)\b/i;
const SOLD_IN_CANS = /^(chopped|diced) tomatoes\b/i;
/** Nothing to do with making the recipe as written. */
const REMARK = /^(aka\b|a\.k\.a|also (called|known)|see (the )?(\w+ )?(note|recipe|tip)|notes?\b|plus\b|or\b|for (serving|garnish\w*|frying|the|dusting|greasing|brushing|sprinkling|drizzling)|to (taste|serve|garnish)|as needed|depending|like |such as|e\.?g\b|i\.e\b|from |approx|preferably|I (like|use)|we (like|use)|if (you|needed|desired)|homemade|store[- ]bought)/i;
const MEASURE = new RegExp(`(?:${NUMBER}\\s*(?:-|–|to|or)\\s*)?${NUMBER}[\\s-]*(?:(?:heaping|scant|dry)\\s+)?(fl\\.? oz|[a-zA-Z]+)\\.?`, 'g');
/** Only says how much it is, in other words: "about 8 ounces; 225 g". */
function isMeasure(note: string): boolean {
  const rest = note.replace(MEASURE, (all, unit) => (unitOf(unit) ? '' : all));
  return rest !== note && !rest.replace(/\b(about|approx(imately)?|around|or|and|each|total|plus)\b|[\s.,;:/~+-]/gi, '');
}
const DESCRIBES = /^(boneless|skinless|skin-on|bone-in|fresh|dried|large|small|medium|ripe|extra-virgin|unsweetened|sweetened|unsalted|salted|low-sodium|low-fat|full-fat)$/i;
/** Another amount or anything at all instead. "Butter or margarine" stays, as either will do. */
const INSTEAD = /,?\s+or\s+(?:about )?(?:\d|whatever|any\b|other\b|more\b|to taste).*$/i;
const PURPOSE = /,?\s+(?:or )?(?:(?:for|to) (?:serving|garnish|serve|taste)|as needed)\b[^,]*(?=,|$)/gi;
const ROOM_TEMPERATURE = /([^,\s])\s+(at room temperature)\b/i;

export type Tidied = {
  ingredient: Ingredient;
  /** Remarks the rules don't know. They are kept with the prep. */
  unsure: string[];
  /** Whether something was left out. */
  cut: boolean;
};

/**
 * Leaves only the ingredient in its name: "large shallot (, minced)" is a large
 * shallot, with "minced" as its prep. Remarks such as other names, brands and
 * "to taste" are left out, except in something typed in, where every word counts.
 */
export function tidyIngredient(given: Ingredient, { typed = false, drop = [] }: { typed?: boolean; /** Unsure remarks to leave out after all. */ drop?: string[] } = {}): Tidied {
  const prep: string[] = given.prep ? [given.prep] : [];
  const unsure: string[] = [];
  let cut = false;
  const sort = (piece: string) => {
    let words = piece.replace(/^[\s,;*-]+|[\s,;*]+$/g, '');
    if (!words) return;
    if (!typed) {
      const without = words.replace(INSTEAD, '');
      cut ||= without !== words;
      words = without;
    }
    if (!typed && (REMARK.test(words) || isMeasure(words) || drop.includes(words))) cut = true;
    else {
      if (!PREP.test(words)) unsure.push(words);
      prep.push(words);
    }
  };

  const saysSize = (note: string) => hasMeasure(note) && isMeasure(note);
  const isExtra = (note: string) => /^plus\b/i.test(note); // Part of the amount, as in "2 cups plus 2 tablespoons".
  let measure = '';
  const notes: string[] = [];
  const sized = !!unitOf(given.unit) || CONTAINER.test(given.name) || aisleOf(given.name, given.unit) === 'Meat and fish' || /\broast\b/i.test(given.name);
  let text = given.name
    // "(2-inch) piece ginger" says how big the piece is.
    .replace(/^\(\s*([^()]*\binch(?:es)?)\)\s*(?=(piece|knob|stick)\b)/i, '$1 ')
    .replace(/\s*\(([^()]*)\)/g, (_, note: string) => {
      // How much it is in other measurements and the size of a can are read from the name.
      if (sized && saysSize(note) && (!measure || isExtra(note))) {
        cut ||= !!measure;
        measure = note.trim();
      }
      else notes.push(...note.split(/;\s*/));
      return ' ';
    })
    .replace(/\*+/g, '').replace(/\s+/g, ' ').replace(/ ,/g, ',').replace(ROOM_TEMPERATURE, '$1, $2').trim();
  if (!typed) {
    const without = text.replace(/ of (?:your )?choice\b/gi, '').replace(PURPOSE, '');
    cut ||= without !== text;
    text = without;
  }

  const pieces = text.split(/,\s+/).filter(Boolean);
  const known = (piece: string) => HAS_PREP.test(piece) || PREP.test(piece) || (REMARK.test(piece) && !/^or\b/i.test(piece)) || /^\d/.test(piece);
  // "Parsley, dill or chives" is one list, and so is "boneless, skinless chicken".
  const lastOf = pieces.findIndex((piece, n) => n > 0 && /(^|\s)(or|and)\s/i.test(piece));
  const isList = lastOf > 0 && !pieces.slice(1, lastOf + 1).some(known);
  let first = isList ? lastOf + 1 : 1;
  const front = isList ? null : text.match(IN_FRONT);
  let name: string;
  if (front && !SOLD_CUT.test(pieces[0]) && !(SOLD_IN_CANS.test(text) && !/^(cup|)$/.test(given.unit))) {
    prep.push(front[1].replace(/(,| and|\s)+$/i, ''));
    const rest = text.slice(front[0].length).split(/,\s+/);
    name = rest.shift()!;
    pieces.splice(0, pieces.length, name, ...rest);
  } else name = pieces.slice(0, first).join(', ');
  while (first < pieces.length && name.split(/,? /).every((word) => DESCRIBES.test(word))) name += `, ${pieces[first++]}`;

  if (!typed) {
    const without = name.replace(INSTEAD, '');
    cut ||= without !== name;
    // Recipes give kosher salt by brand, as one is saltier than the other.
    name = without.replace(/^(Diamond Crystal|Morton)$/, '$1 kosher salt');
  }
  for (const piece of [...pieces.slice(first), ...notes]) {
    if (!measure && sized && saysSize(piece)) measure = piece;
    else sort(piece);
  }
  name = name.replace(/^of\s+/i, '').trim();
  if (!name) return { ingredient: given, unsure: [], cut: false };
  const { prep: _, ...rest } = given;
  return { ingredient: { ...rest, name: measure ? `${name} (${measure})` : name, ...(prep.length > 0 && { prep: prep.join(', ') }) }, unsure, cut };
}

/** An ingredient as someone typed it. */
export const readIngredient = (line: string): Ingredient => tidyIngredient(splitIngredient(line), { typed: true }).ingredient;

/** An ingredient as one line that `readIngredient` reads: "1½ cups flour, sifted". */
export const ingredientLine = (i: Ingredient) => `${writeMeasure({ ...i, exact: true })} ${i.name}${i.prep ? `, ${i.prep}` : ''}`.trim();
