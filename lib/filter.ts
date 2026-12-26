import type { RecipeSummary } from './types';

export type Filters = { categories: string[]; sources: string[]; maxMinutes: number };
/** One thing to filter by: a category, a source or the longest a recipe may take. */
export type Filter = { kind: 'category' | 'source'; value: string } | { kind: 'time'; value: number };
/** A filter that what is typed could become. `rest` finishes the word, `before` is what else was typed. */
export type Guess = { filter: Filter; rest: string; before: string };
/** `hit` is the ingredient a search found, when the name doesn't say why it's there. */
export type Row = RecipeSummary & { hit: string };

const TIMES = [15, 30, 60];
const LIST = { category: 'categories', source: 'sources' } as const;

export const labelOf = (f: Filter) => (f.kind !== 'time' ? f.value : f.value === 60 ? '1 hour or less' : `${f.value} min or less`);

export const picked = (filters: Filters, f: Filter) => (f.kind === 'time' ? filters.maxMinutes === f.value : filters[LIST[f.kind]].includes(f.value));

/** The change that picks a filter, or drops it when it is already picked. */
export function toggled(filters: Filters, f: Filter): Partial<Filters> {
  const on = picked(filters, f);
  if (f.kind === 'time') return { maxMinutes: on ? 0 : f.value };
  const list = filters[LIST[f.kind]];
  return { [LIST[f.kind]]: on ? list.filter((x) => x !== f.value) : [...list, f.value] };
}

export const allPicked = ({ categories, sources, maxMinutes }: Filters): Filter[] => [
  ...categories.map((value) => ({ kind: 'category' as const, value })),
  ...(maxMinutes ? [{ kind: 'time' as const, value: maxMinutes }] : []),
  ...sources.map((value) => ({ kind: 'source' as const, value })),
];

/** The time filter a recipe falls under, or null when it takes over an hour or doesn't say. */
export function timeFilter(minutes: number): Filter | null {
  const value = minutes ? TIMES.find((t) => minutes <= t) : undefined;
  return value ? { kind: 'time', value } : null;
}

/** Categories and sources, the most used first. */
function namesOf(recipes: RecipeSummary[], kind: 'category' | 'source'): Filter[] {
  const counts = new Map<string, number>();
  for (const r of recipes) if (r[kind]) counts.set(r[kind], (counts.get(r[kind]) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value]) => ({ kind, value }));
}

/** Reads the end of what is typed as a filter: "chicken 30" can become "chicken" and "30 min or less". */
export function guessFilter(recipes: RecipeSummary[], filters: Filters, typed: string): Guess | null {
  const words = typed.split(' ');
  const all: Filter[] = [...TIMES.map((value) => ({ kind: 'time' as const, value })), ...namesOf(recipes, 'category'), ...namesOf(recipes, 'source')]
    .filter((f) => !picked(filters, f));
  for (let i = 0; i < words.length; i++) {
    const end = words.slice(i).join(' ').toLowerCase();
    if (!words[i]) continue;
    const filter = all.find((f) => labelOf(f).toLowerCase().startsWith(end));
    if (filter) return { filter, rest: labelOf(filter).slice(end.length), before: words.slice(0, i).join(' ').trim() };
  }
  return null;
}

const wordsOf = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/** The ingredient that explains the match, '' when the name, category and source do, or null when a word is nowhere. */
function search(r: RecipeSummary, words: string[]): string | null {
  const about = `${r.title}\n${r.category}\n${r.source}`.toLowerCase();
  let hit = '';
  for (const word of words) {
    if (about.includes(word)) continue;
    const ingredient = r.ingredients.find((i) => i.toLowerCase().includes(word));
    if (!ingredient) return null;
    hit ||= ingredient.split(',')[0];
  }
  return hit;
}

/** The recipes that fit the filters and hold every typed word. A time counts while it is still being typed. */
export function matching(recipes: RecipeSummary[], { categories, sources, maxMinutes }: Filters, typed: string, guess: Guess | null): Row[] {
  const words = wordsOf(typed);
  const most = guess?.filter.kind === 'time' ? guess.filter.value : 0;
  const others = most ? wordsOf(guess!.before) : [];
  const within = (r: RecipeSummary, limit: number) => r.minutes > 0 && r.minutes <= limit;
  return recipes.flatMap((r) => {
    if (categories.length && !categories.includes(r.category)) return [];
    if (sources.length && !sources.includes(r.source)) return [];
    if (maxMinutes && !within(r, maxMinutes)) return [];
    const hit = search(r, words) ?? (most && within(r, most) ? search(r, others) : null);
    return hit === null ? [] : [{ ...r, hit }];
  });
}
