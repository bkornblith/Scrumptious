import { randomUUID } from 'node:crypto';
import { quantity, unitOf } from '../amounts';
import { webAddress } from '../format';
import { repairStarts } from '../plan';
import type { Ingredient, Recipe, RecipeInput, RecipeSummary, Starts } from '../types';
import { UserError } from './errors';
import { splitIngredient } from './import/ingredient';
import { storage as defaultStorage, type Storage } from './storage';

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
  if (typeof i.amount === 'string') return name ? splitIngredient(`${text(i.amount, 80)} ${name}`) : { amount: null, unit: '', name };
  const unit = text(i.unit, 40);
  return { ...quantity(i.amount, i.max), unit: unitOf(unit) ?? unit, name };
}

/** Turns whatever was sent into a well-formed recipe. */
export function cleanRecipe(value: unknown): RecipeInput {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const title = text(raw.title, 300);
  if (!title) throw new UserError('Give it a name first.');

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

  return {
    title,
    category: text(raw.category, 60) || 'Uncategorized',
    serves: whole(raw.serves, 1, 1000),
    minutes: whole(raw.minutes, 0, 100000),
    source: text(raw.source, 120),
    link: webAddress(text(raw.link, 2000)),
    picture: picture(raw.picture),
    ingredients: items(raw.ingredients, 300)
      .map(cleanIngredient)
      .filter((i) => i.name),
    steps: repairStarts(steps),
  };
}

export const summarize = (r: Recipe): RecipeSummary => ({
  id: r.id, title: r.title, category: r.category, minutes: r.minutes, source: r.source, link: r.link,
  ingredients: r.ingredients.map((i) => i.name), stepCount: r.steps.length,
});

const picturesOf = (r: Recipe) => [r.picture, ...r.steps.map((s) => s.picture)].filter(Boolean);

const decode = <T>(body: Uint8Array): T => JSON.parse(new TextDecoder().decode(body));
const decodeRecipe = (body: Uint8Array): Recipe => {
  const recipe = decode<Recipe>(body);
  return { ...recipe, ingredients: recipe.ingredients.map(cleanIngredient) };
};
const keyFor = (id: string) => {
  if (!ID.test(id)) throw new UserError('That recipe isn’t here any more.', 404);
  return `${FOLDER}${id}.json`;
};

export class RecipeBook {
  constructor(private store: Storage = defaultStorage()) {}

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
    const results = await Promise.allSettled(unused.map((name) => this.store.delete(`pictures/${name}`)));
    // The recipe itself is already changed, so a leftover file isn't worth an error.
    for (const r of results) if (r.status === 'rejected') console.warn('Left a picture behind:', r.reason);
  }

  /** Applies a change to the index, starting over if someone else changed it meanwhile. */
  private async changeIndex(change: (all: RecipeSummary[]) => RecipeSummary[]): Promise<RecipeSummary[]> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      if (attempt) await new Promise((r) => setTimeout(r, Math.random() * 100 * attempt));
      const current = await this.store.get(INDEX);
      const next = change(current ? decode(current.body) : await this.readAll());
      const condition = current ? { ifMatch: current.etag } : { ifAbsent: true as const };
      if (await this.store.put(INDEX, JSON.stringify(next), JSON_TYPE, condition)) return next;
    }
    throw new Error('The recipe index kept changing');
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
