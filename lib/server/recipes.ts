import { randomUUID } from 'node:crypto';
import { quantity, unitOf } from '../amounts';
import { webAddress } from '../format';
import { repairStarts } from '../plan';
import type { Ingredient, Note, NoteKind, Recipe, RecipeInput, RecipeSummary, Starts, Step } from '../types';
import { UserError } from './errors';
import { splitIngredient } from './import/ingredient';
import { linesOf, onlyServes, saysNothing } from './import/lines';
import { SKETCHES, updateJson, type Storage } from './storage';

// Each recipe is its own object, and index.json holds a summary of all of them
// so the list loads with one read. The recipes are the truth: if the index is
// ever missing it is rebuilt from them.
const FOLDER = 'recipes/';
const INDEX = 'index.json';
const JSON_TYPE = 'application/json';
const ID = /^[a-z0-9-]{8,40}$/;
export const PICTURE_NAME = /^[a-z0-9-]{8,40}\.webp$/;

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const whole = (value: unknown, min: number, max: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
};
const items = (value: unknown, max: number) =>
  (Array.isArray(value) ? value.slice(0, max) : []).filter((x) => x && typeof x === 'object') as Record<string, unknown>[];
const picture = (value: unknown) => (typeof value === 'string' && PICTURE_NAME.test(value) ? value : '');

/** Recipes saved before amounts were numbers hold them as text, such as "1 1/2 cups". */
function cleanIngredient(i: Record<string, unknown>): Ingredient {
  const name = text(i.name, 500);
  const section = text(i.section, 80);
  if (typeof i.amount === 'string') return name ? splitIngredient(`${text(i.amount, 80)} ${name}`) : { amount: null, unit: '', name };
  const unit = text(i.unit, 40);
  return { ...quantity(i.amount, i.max), unit: unitOf(unit) ?? unit, name, ...(section && { section }) };
}

const NOTE_KINDS: NoteKind[] = ['tip', 'ahead', 'storage'];

function cleanNotes(value: unknown, steps: { key: number }[]): Note[] {
  return items(value, 300).flatMap((n) => {
    const kind = NOTE_KINDS.find((k) => k === n.kind);
    const words = text(n.text, 5000);
    return kind && words ? [{ kind, text: words, after: steps.find((s) => s.key === n.after)?.key ?? null }] : [];
  });
}

/**
 * Serving isn't a step. A step that only says so goes, and a suggestion such as
 * "Serve with lime wedges" stays as a tip. Its picture moves to the step before.
 */
function withoutServing<T extends { steps: Step[]; notes: Note[] }>(recipe: T): T {
  const serves = (s: Step) => s.text !== '' && linesOf(s.text).every(onlyServes);
  if (!recipe.steps.some(serves) || recipe.steps.every(serves)) return recipe;
  const steps: Step[] = [];
  const notes: Note[] = recipe.notes.filter((n) => n.after === null);
  for (const step of recipe.steps) {
    const before = steps.at(-1);
    if (serves(step)) {
      if (before && !before.picture) before.picture = step.picture;
      if (!saysNothing(step.text)) notes.push({ kind: 'tip', text: step.text, after: before?.key ?? null });
    } else {
      steps.push({ ...step });
    }
    for (const n of recipe.notes) if (n.after === step.key) notes.push({ ...n, after: steps.at(-1)?.key ?? null });
  }
  return { ...recipe, steps: repairStarts(steps), notes };
}

/** Turns whatever was sent into a well-formed recipe. */
export function cleanRecipe(value: unknown): RecipeInput {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const title = text(raw.title, 300);
  if (!title) throw new UserError('Give it a name first.');

  const original = (Array.isArray(raw.original) ? raw.original : []).slice(0, 300).map((x) => text(x, 5000)).filter(Boolean);
  const used = new Set<number>();
  const steps = items(raw.steps, 300)
    .map((s) => {
      let key = whole(s.key, 1, 1e6);
      while (used.has(key)) key += 1;
      used.add(key);
      const starts: Starts = s.starts === 'with' || typeof s.starts === 'number' ? s.starts : 'after';
      return { key, text: text(s.text, 5000), minutes: whole(s.minutes, 0, 20000), handsOff: s.handsOff === true, starts, picture: picture(s.picture) };
    })
    .filter((s) => s.text || s.picture);

  return withoutServing({
    title,
    category: text(raw.category, 60) || 'Uncategorized',
    serves: whole(raw.serves, 1, 1000),
    minutes: whole(raw.minutes, 0, 100000),
    source: text(raw.source, 120),
    link: webAddress(text(raw.link, 2000)),
    picture: picture(raw.picture),
    ingredients: items(raw.ingredients, 300)
      .map(cleanIngredient)
      .filter((i) => i.name)
      // Under the last heading, those without a section would look like part of it.
      .sort((a, b) => Number(!!a.section) - Number(!!b.section)),
    steps: repairStarts(steps),
    notes: cleanNotes(raw.notes, steps),
    ...(original.length > 0 && { original }),
  });
}

export const summarize = (r: Recipe): RecipeSummary => ({
  id: r.id, title: r.title, category: r.category, minutes: r.minutes, source: r.source, link: r.link,
  ingredients: r.ingredients.map((i) => i.name), stepCount: r.steps.length,
});

const picturesOf = (r: Recipe) => [r.picture, ...r.steps.map((s) => s.picture)].filter(Boolean);

const decode = <T>(body: Uint8Array): T => JSON.parse(new TextDecoder().decode(body));
const decodeRecipe = (body: Uint8Array): Recipe => {
  const recipe = decode<Recipe>(body);
  // Recipes saved before notes existed have none.
  return withoutServing({ ...recipe, ingredients: recipe.ingredients.map(cleanIngredient), notes: recipe.notes ?? [] });
};
const keyFor = (id: string) => {
  if (!ID.test(id)) throw new UserError('That recipe isn’t here any more.', 404);
  return `${FOLDER}${id}.json`;
};

export class RecipeBook {
  constructor(private store: Storage) {}

  async list(): Promise<RecipeSummary[]> {
    const index = await this.store.get(INDEX);
    if (index) return decode(index.body);
    return this.changeIndex((all) => all);
  }

  async get(id: string): Promise<Recipe> {
    const found = await this.store.get(keyFor(id));
    if (!found) throw new UserError('That recipe isn’t here any more.', 404);
    return decodeRecipe(found.body);
  }

  async save(input: RecipeInput, id: string = randomUUID()): Promise<Recipe> {
    const recipe: Recipe = { ...input, id };
    const before = await this.store.get(keyFor(id));
    await this.store.put(keyFor(id), JSON.stringify(recipe), JSON_TYPE);
    await this.changeIndex((all) => [summarize(recipe), ...all.filter((r) => r.id !== id)]);
    if (before) await this.dropPictures(decode<Recipe>(before.body), picturesOf(recipe));
    return recipe;
  }

  async remove(id: string): Promise<void> {
    const before = await this.store.get(keyFor(id));
    // The recipe goes first, so a rebuilt index can't bring it back.
    await this.store.delete(keyFor(id));
    await this.changeIndex((all) => all.filter((r) => r.id !== id));
    if (before) await this.dropPictures(decode<Recipe>(before.body), []);
  }

  /** Deletes the pictures a recipe no longer uses. */
  private async dropPictures(before: Recipe, keep: string[]) {
    const unused = [...new Set(picturesOf(before))].filter((name) => !keep.includes(name));
    const results = await Promise.allSettled(unused.flatMap((name) => [this.store.delete(`pictures/${name}`), this.store.delete(SKETCHES + name)]));
    // The recipe itself is already changed, so a leftover file isn't worth an error.
    for (const r of results) if (r.status === 'rejected') console.warn('Left a picture behind:', r.reason);
  }

  private changeIndex(change: (all: RecipeSummary[]) => RecipeSummary[]): Promise<RecipeSummary[]> {
    return updateJson(this.store, INDEX, () => this.readAll(), change);
  }

  private async readAll(): Promise<RecipeSummary[]> {
    const keys = await this.store.list(FOLDER);
    const all: RecipeSummary[] = [];
    for (let i = 0; i < keys.length; i += 20) {
      const batch = await Promise.all(keys.slice(i, i + 20).map((key) => this.store.get(key)));
      all.push(...batch.filter((r) => r !== null).map((r) => summarize(decodeRecipe(r.body))));
    }
    return all;
  }
}
