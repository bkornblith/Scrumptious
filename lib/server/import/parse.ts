import type { Ingredient } from '../../types';
import { attr, parsePage, plain, textOf, walk, type Element } from './html';
import { splitIngredient } from '../../ingredient';
import { findSections, isHeadingLine, sectionName } from './sections';
import { labelled, type Paragraph } from './steps';

export type FoundRecipe = {
  title: string;
  categories: string[];
  serves: number;
  minutes: number;
  siteName: string;
  picture: string;
  ingredients: Ingredient[];
  steps: Paragraph[];
  /** What the page keeps apart as notes. */
  notes: string[];
};

type Json = Record<string, unknown>;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const isType = (value: Json, type: string) => list(value['@type']).some((t) => String(t).replace(/^.*[/:]/, '') === type);

/** "PT1H30M" in minutes. */
export function isoMinutes(value: unknown): number {
  const m = String(value ?? '').match(/^P(?:(\d+)D)?(?:T(?:([\d.]+)H)?(?:([\d.]+)M)?(?:[\d.]+S)?)?$/i);
  return m ? Math.round(Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) : 0;
}

function pictureIn(value: unknown, base: string): string {
  for (const item of list(value)) {
    const url = typeof item === 'string' ? item : isObject(item) ? (item.url ?? item.contentUrl ?? item['@id']) : '';
    const first = list(url)[0];
    if (typeof first !== 'string' || !first.trim()) continue;
    try {
      const full = new URL(first.trim(), base);
      if (/^https?:$/.test(full.protocol)) return full.href;
    } catch {
      // Not an address; try the next one.
    }
  }
  return '';
}

export const NUMBERED = /^(?:step\s*)?\d+\s*[.):-]\s+/i;
const lines = (value: unknown) => plain(value).split('\n').map((l) => l.replace(NUMBERED, '').trim()).filter((l) => l && !/^step\s*\d+:?$/i.test(l));

/** The name of a step, such as "Make the crust". Often it only repeats how the text begins, and then it is left out. */
function labelOf(name: string, text: string): string {
  const label = name.replace(/\s*(:|\.{3}|…)$/, '');
  const inText = new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu));
  const says = (label.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).some((word) => !inText.has(word));
  return says && label.length <= 100 && !/^(step )?\d+$/i.test(label) ? label : '';
}

function stepsFrom(value: unknown, base: string): FoundRecipe['steps'] {
  return list(value).flatMap((item): FoundRecipe['steps'] => {
    if (!isObject(item)) return lines(item).map((text) => ({ text, picture: '' }));
    const nested = item.itemListElement;
    const text = lines(item.text ?? item.description).join(' ');
    if (nested && !text) return stepsFrom(isObject(nested) && !nested['@type'] ? Object.values(nested) : nested, base);
    const words = text || lines(item.name).join(' ');
    const label = text && labelOf(lines(item.name).join(' '), text);
    return words ? [{ text: words, picture: pictureIn(item.image, base), ...(label && { label }) }] : [];
  });
}

const NOTES_NAME = /^(recipe )?(notes?|tips?|storage|storing|make[- ]ahead)\b/i;
const isNotes = (item: unknown) => isObject(item) && isType(item, 'HowToSection') && NOTES_NAME.test(plain(item.name));

const NOTES_CLASS = /(^|[\s_-])(recipe[_-]?notes?|tasty-recipes-notes|mv-create-notes)(?=$|\s|-(container|content|wrapper|body))/i;
const NOT_WORTH_KEEPING = /\b(affiliate|nutrition(al)?|calories|sponsored|instagram|pinterest)\b/i;

/** The notes box that recipe plugins put under the steps. A heading in it is joined to the line it is about. */
function pageNotes(page: Element[]): string[] {
  const box = page.find((el) => NOTES_CLASS.test(attr(el, 'class')));
  const notes: string[] = [];
  let heading = '';
  for (const line of box ? lines(textOf(box)) : []) {
    if (/^(recipe )?notes?:?$/i.test(line)) continue;
    if (line.length < 40 && !/[.!?]$/.test(line)) {
      heading = line.replace(/:$/, '');
      continue;
    }
    if (!NOT_WORTH_KEEPING.test(line)) notes.push(heading ? `${heading}: ${line}` : line);
    heading = '';
  }
  return notes.slice(0, 20);
}

function findRecipe(root: unknown): Json | null {
  const stack: { value: unknown; depth: number }[] = [{ value: root, depth: 0 }];
  let best: Json | null = null;
  while (stack.length) {
    const { value, depth } = stack.pop()!;
    if (depth > 12) continue;
    if (isObject(value) && isType(value, 'Recipe') && (!best || (!best.recipeIngredient && value.recipeIngredient))) best = value;
    const below = Array.isArray(value) ? value : isObject(value) ? Object.values(value) : [];
    for (const v of below) if (typeof v === 'object' && v !== null) stack.push({ value: v, depth: depth + 1 });
  }
  return best;
}

/** Ingredients are meant to be text, but some sites give each as an object, or all of them inside one. */
const ingredientLines = (value: unknown): string[] => list(value).flatMap((i) => {
  if (!isObject(i)) return lines(i);
  if (i.itemListElement) return ingredientLines(i.itemListElement);
  if (isObject(i.item)) return ingredientLines(i.item);
  const amount = i.amount ?? i.quantity ?? i.requiredQuantity ?? i.value;
  const parts = isObject(amount) ? [amount.value, amount.unitText] : [amount, i.unitText];
  return lines([...parts, i.name ?? i.text].map((part) => plain(part)).filter(Boolean).join(' '));
});

/** Ingredients with the section each is for, from headings in the list itself or else from the page. */
export function ingredientsFrom(value: unknown, page: Element[] = []): Ingredient[] {
  let section = '';
  const found = ingredientLines(value).flatMap((line) => {
    if (!isHeadingLine(line)) return [{ line, section }];
    section = sectionName(line);
    return [];
  });
  const onPage = section || !page.length ? null : findSections(page[0], found.map((i) => i.line));
  return found.map((i, n) => {
    const name = onPage?.[n] ?? i.section;
    return { ...splitIngredient(i.line), ...(name && { section: name }) };
  });
}

function fromData(r: Json, base: string, page: Element[]): Omit<FoundRecipe, 'siteName'> {
  const instructions = list(r.recipeInstructions);
  const yields = list(r.recipeYield ?? r.yield).map((y) => plain(isObject(y) ? y.value : y));
  const parts = isoMinutes(r.prepTime) + isoMinutes(r.cookTime);
  return {
    title: plain(r.name ?? r.headline).split('\n')[0] ?? '',
    categories: list(r.recipeCategory).flatMap((c) => plain(c).split(/[,\n]/)).map((c) => c.trim()).filter(Boolean),
    serves: Number(yields.map((y) => y.match(/\d+/)?.[0]).find(Boolean) ?? 0),
    minutes: isoMinutes(r.totalTime) || parts,
    picture: pictureIn(r.image, base),
    ingredients: ingredientsFrom(r.recipeIngredient ?? r.ingredients, page),
    steps: stepsFrom(instructions.filter((i) => !isNotes(i)), base),
    notes: stepsFrom(instructions.filter(isNotes), base).map((s) => labelled(s.label, s.text)),
  };
}

/** Older sites say what each part of the page is by its class: h-recipe, and hRecipe before it. */
const CLASSES: Record<string, string> = {
  'p-name': 'name', fn: 'name', 'p-ingredient': 'recipeIngredient', ingredient: 'recipeIngredient', 'e-instructions': 'recipeInstructions', instructions: 'recipeInstructions',
  'p-yield': 'recipeYield', yield: 'recipeYield', 'dt-duration': 'totalTime', duration: 'totalTime', 'u-photo': 'image', photo: 'image',
};
/** The ways a page can mark up the recipe it shows: schema.org as microdata or RDFa, and recipe classes. */
const MARKUP: { isRecipe: (el: Element) => boolean; props: (el: Element) => string[] }[] = [
  { isRecipe: (el) => /schema\.org\/Recipe\/?(\s|$)/i.test(attr(el, 'itemtype')), props: (el) => attr(el, 'itemprop').split(/\s+/) },
  { isRecipe: (el) => /(^|[\s:/])Recipe(\s|$)/.test(attr(el, 'typeof')), props: (el) => attr(el, 'property').split(/\s+/).map((p) => p.replace(/^.*[:/]/, '')) },
  { isRecipe: (el) => /(^|\s)h-?recipe(\s|$)/.test(attr(el, 'class')), props: (el) => attr(el, 'class').split(/\s+/).map((c) => (Object.hasOwn(CLASSES, c) ? CLASSES[c] : '')) },
];

/** Reads a recipe marked up in the page itself into the same shape as JSON-LD. */
function fromMarkup(page: Element[]): Json | null {
  for (const { isRecipe, props } of MARKUP) {
    const root = page.find(isRecipe);
    if (!root) continue;
    const data: Record<string, unknown[]> = {};
    for (const el of walk(root)) {
      for (const prop of props(el).filter(Boolean)) {
        const value = attr(el, 'content') || attr(el, 'datetime') || (el.tagName === 'img' ? attr(el, 'src') : textOf(el));
        if (value) (data[prop] ??= []).push(value);
      }
    }
    if (data.recipeIngredient || data.ingredients) return { ...data, name: data.name?.[0], totalTime: data.totalTime?.[0], prepTime: data.prepTime?.[0], cookTime: data.cookTime?.[0] };
  }
  return null;
}

/** Last resort: the lists that follow an "Ingredients" and an "Instructions" heading. */
function fromHeadings(page: Element[], title: string): Json | null {
  const after = (heading: RegExp) => {
    const at = page.findIndex((el) => /^h[1-6]$/.test(el.tagName) && heading.test(textOf(el)));
    if (at < 0) return [];
    const level = page[at].tagName;
    const found: string[] = [];
    for (const el of page.slice(at + 1)) {
      if (/^h[1-6]$/.test(el.tagName) && el.tagName <= level) break;
      if (el.tagName === 'li') found.push(textOf(el).replace(/\n/g, ' '));
    }
    return found.filter(Boolean);
  };
  const recipeIngredient = after(/^(the )?ingredients\b/i);
  const recipeInstructions = after(/^(instructions|directions|method|steps|preparation|how to make)\b/i);
  return recipeIngredient.length || recipeInstructions.length ? { name: title, recipeIngredient, recipeInstructions } : null;
}

function readJsonLd(text: string): unknown {
  // Comments around it and a comma after the last item are common mistakes too.
  const body = text.trim().replace(/^<!--|-->$/g, '').replace(/^\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>$/g, '').replace(/;\s*$/, '');
  try {
    return JSON.parse(body);
  } catch {
    try {
      // Raw line breaks inside strings are a common mistake on recipe sites.
      return JSON.parse(body.replace(/"(?:[^"\\]+|\\[\s\S])*"|,(?=\s*[\]}])/g, (s) => (s === ',' ? '' : s.replace(/[\r\n]+/g, '\\n').replace(/[\u0000-\u001f]/g, ' '))));
    } catch {
      return null;
    }
  }
}

export function parseRecipe(html: string, url: string): FoundRecipe | null {
  const page = [...walk(parsePage(html))];
  const meta = (name: string) => {
    const el = page.find((e) => e.tagName === 'meta' && (attr(e, 'property') === name || attr(e, 'name') === name));
    return el ? plain(attr(el, 'content')) : '';
  };
  const heading = page.find((e) => e.tagName === 'h1');
  const title = (heading && textOf(heading).split('\n')[0]) || meta('og:title');

  const scripts = page.filter((e) => e.tagName === 'script' && /ld\+json/i.test(attr(e, 'type')));
  const linked = scripts.map((e) => readJsonLd(e.childNodes.map((n) => ('value' in n ? n.value : '')).join('')));
  // The copy of the recipe that sites hide in the page for search engines comes first. What it leaves out is taken
  // from the page itself. Headings alone only count as a recipe when they have both ingredients and steps.
  const marked = findRecipe(linked) ?? fromMarkup(page);
  const rest = [marked && fromMarkup(page), fromHeadings(page, title)].flatMap((d) => (d ? [fromData(d, url, page)] : []));
  const found = marked ? fromData(marked, url, page) : rest.find((r) => r.title && r.ingredients.length && r.steps.length);
  if (!found) return null;
  if (!found.ingredients.length) found.ingredients = rest.find((r) => r.ingredients.length)?.ingredients ?? [];
  if (!found.steps.length) found.steps = rest.find((r) => r.steps.length)?.steps ?? [];
  if (!found.ingredients.length && !found.steps.length) return null;
  return {
    ...found,
    notes: found.notes.length ? found.notes : pageNotes(page),
    title: found.title || title || 'Untitled recipe',
    picture: found.picture || pictureIn(meta('og:image'), url),
    siteName: meta('og:site_name').slice(0, 60),
  };
}
