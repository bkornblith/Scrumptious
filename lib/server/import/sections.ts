import { plainFractions } from '../../amounts';
import { BREAKS, childrenOf, HIDDEN, textOf, walk, type Element } from './html';

// Recipe data for apps lists ingredients without the headings they stand under,
// such as "Crust" and "Filling". The page itself has them, so this finds the
// ingredients there again and reads the headings between them.

type Entry = { tag: string; text: string; words: Set<string> };

/** Words only: sites write the amounts in their data differently from those on the page. */
const wordsOf = (text: string) => new Set(plainFractions(text).toLowerCase().match(/\p{L}{2,}/gu) ?? []);

const isBlock = (el: Element) => BREAKS.test(el.tagName) && el.tagName !== 'br';
function holds(el: Element, test: (inner: Element) => boolean): boolean {
  for (const inner of walk(el)) if (test(inner)) return true;
  return false;
}

/** The page as list items, headings and short texts, in reading order. */
function entriesOf(root: Element): Entry[] {
  const found: Entry[] = [];
  const stack = [root];
  while (stack.length) {
    const el = stack.pop()!;
    if (HIDDEN.test(el.tagName) || /^(head|nav|button|select|footer)$/.test(el.tagName)) continue;
    const whole = el.tagName === 'li' ? !holds(el, (inner) => inner.tagName === 'li') : !holds(el, isBlock);
    if (whole) {
      const text = textOf(el).replace(/\n/g, ' ');
      if (text) found.push({ tag: el.tagName, text, words: wordsOf(text) });
      continue;
    }
    const below = childrenOf(el);
    for (let i = below.length - 1; i >= 0; i -= 1) {
      const node = below[i];
      if ('tagName' in node) stack.push(node);
    }
  }
  return found;
}

/** The page may leave out a note or add a second measure, so most words have to agree, not all. */
function sameIngredient(wanted: Set<string>, entry: Entry): boolean {
  if (!wanted.size) return false;
  let common = 0;
  for (const word of wanted) if (entry.words.has(word)) common += 1;
  return common >= wanted.size * 0.6 && common >= entry.words.size * 0.3;
}

const NOT_A_SECTION = /^(\W*|ingredients?|us( customary)?|metric|units?|scale|servings?|yield|print|save|cook mode.*|advertisement|instructions|directions|method|shop.*|.*\b(ingredients list|your screen|add to cart)\b.*)$/i;

/** "For the crust:" as "For the crust", or empty when the text isn't a heading. */
export function sectionName(text: string): string {
  const name = text.replace(/\s*:$/, '').trim();
  if (name.length > 60 || /[.!?]$|^[\d½⅓⅔¼¾⅛*]/.test(name) || NOT_A_SECTION.test(name)) return '';
  return name === name.toUpperCase() ? name[0] + name.slice(1).toLowerCase() : name;
}

/** Some sites put the headings in the list of ingredients: "For the crust:". */
export const isHeadingLine = (line: string) => /:$/.test(line) && sectionName(line) !== '';

/** How many entries may stand between two ingredients: a heading, and something in the way. */
const REACH = 4;

/** Where each ingredient stands when the list starts at `start`. -1 for one that isn't there. */
function follow(start: number, wanted: Set<string>[], items: number[], entries: Entry[]): number[] {
  let next = start;
  return wanted.map((words) => {
    for (let i = next; i < Math.min(next + REACH, items.length); i += 1) {
      if (sameIngredient(words, entries[items[i]])) {
        next = i + 1;
        return items[i];
      }
    }
    return -1;
  });
}

/** The section of each ingredient, given where they stand, or null when these aren't sections. */
function readHeadings(places: number[], entries: Entry[]): string[] | null {
  const headingBefore = (at: number, after: number, like?: Entry[]): Entry | undefined =>
    entries.slice(Math.max(after + 1, at - REACH), at).reverse().find((e) => (!like || like.some((h) => h.tag === e.tag)) && (e.tag === 'li' ? isHeadingLine(e.text) : sectionName(e.text) !== ''));

  const headings: (Entry | undefined)[] = [];
  let last = -1;
  for (const at of places) {
    headings.push(at < 0 || last < 0 ? undefined : headingBefore(at, last));
    if (at >= 0) last = at;
  }
  const inner = headings.filter((h) => h !== undefined);
  if (!inner.length) return null;
  // What stands above the whole list is only a section when it looks like the others.
  const first = places.findIndex((at) => at >= 0);
  headings[0] = headingBefore(places[first], -1, inner);

  const names = headings.filter((h) => h !== undefined).map((h) => sectionName(h.text));
  // A label on every ingredient, or the same one again and again, is something else.
  if (new Set(names).size < names.length || names.length > places.length / 1.5) return null;
  let section = '';
  return headings.map((h) => (section = h ? sectionName(h.text) : section));
}

/** The section each ingredient stands under on the page, or null when it has none. */
export function findSections(root: Element, ingredients: string[]): string[] | null {
  if (ingredients.length < 2) return null;
  const wanted = ingredients.map(wordsOf);
  const entries = entriesOf(root);
  const all = entries.map((_, i) => i);
  for (const items of [all.filter((i) => entries[i].tag === 'li'), all]) {
    for (let start = 0; start < items.length; start += 1) {
      if (!sameIngredient(wanted[0], entries[items[start]])) continue;
      const places = follow(start, wanted, items, entries);
      if (places.filter((at) => at >= 0).length < wanted.length * 0.8) continue;
      const sections = readHeadings(places, entries);
      if (sections) return sections;
    }
  }
  return null;
}
