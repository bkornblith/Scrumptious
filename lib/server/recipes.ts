import { randomUUID } from 'node:crypto';
import { UserError } from '../errors';
import { cleanIngredient, summarize, withoutServing } from '../recipe';
import type { Recipe, RecipeInput, RecipeSummary } from '../types';
import { SKETCHES, updateJson, type Storage, type StoredObject } from './storage';

// Each recipe is its own object, and index.json holds a summary of all of them
// so the list loads with one read. The recipes are the truth: if the index is
// ever missing it is rebuilt from them.
const FOLDER = 'recipes/';
const INDEX = 'index.json';
const JSON_TYPE = 'application/json';
const ID = /^[a-z0-9-]{8,40}$/;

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

  /** Several at once. Those that are gone are left out. */
  async some(ids: string[]): Promise<Recipe[]> {
    const found = await Promise.all(ids.map((id) => this.store.get(keyFor(id))));
    return found.flatMap((f) => (f ? [decodeRecipe(f.body)] : []));
  }

  async save(input: RecipeInput, id: string = randomUUID()): Promise<Recipe> {
    const recipe: Recipe = { ...input, id, version: randomUUID() };
    const index = this.readIndex();
    const before = await this.store.get(keyFor(id));
    await this.store.put(keyFor(id), JSON.stringify(recipe), JSON_TYPE);
    await this.changeIndex((all) => [summarize(recipe), ...all.filter((r) => r.id !== id)], index);
    if (before) await this.dropPictures(decode<Recipe>(before.body), picturesOf(recipe));
    return recipe;
  }

  async remove(id: string): Promise<void> {
    const key = keyFor(id);
    const index = this.readIndex();
    const before = await this.store.get(key);
    // The recipe goes first, so a rebuilt index can't bring it back.
    await this.store.delete(key);
    await this.changeIndex((all) => all.filter((r) => r.id !== id), index);
    if (before) await this.dropPictures(decode<Recipe>(before.body), []);
  }

  /**
   * Called when the pictures of a new recipe are copied (true) or couldn't be (false). It may have been changed or
   * deleted meanwhile, so what it no longer uses goes. Answers with the recipe if it had to let go of a picture.
   */
  async settlePictures(id: string, copied: Map<string, boolean>): Promise<Recipe | null> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const found = await this.store.get(keyFor(id));
      const recipe = found && decodeRecipe(found.body);
      const used = recipe ? picturesOf(recipe) : [];
      const have = (name: string) => (copied.get(name) === false ? '' : name);
      const unused = [...copied.keys()].filter((name) => have(name) && !used.includes(name));
      if (!recipe || used.every(have)) {
        await this.deletePictures(unused);
        return null;
      }
      const next: Recipe = { ...recipe, version: randomUUID(), picture: have(recipe.picture), steps: recipe.steps.map((s) => ({ ...s, picture: have(s.picture) })) };
      if (!(await this.store.put(keyFor(id), JSON.stringify(next), JSON_TYPE, { ifMatch: found.etag }))) continue;
      await this.changeIndex((all) => all.map((r) => (r.id === id ? summarize(next) : r)));
      await this.deletePictures(unused);
      return next;
    }
    throw new Error(`${id} kept changing`);
  }

  /** Read while the recipe itself is, which saves a trip. If it changes meanwhile, changeIndex reads it again. */
  private readIndex() {
    const index = this.store.get(INDEX);
    index.catch(() => {}); // Whoever waits for it hears of it.
    return index;
  }

  /** Deletes the pictures a recipe no longer uses. */
  private async dropPictures(before: Recipe, keep: string[]) {
    await this.deletePictures([...new Set(picturesOf(before))].filter((name) => !keep.includes(name)));
  }

  private async deletePictures(unused: string[]) {
    const results = await Promise.allSettled(unused.flatMap((name) => [this.store.delete(`pictures/${name}`), this.store.delete(SKETCHES + name)]));
    // The recipe itself is already changed, so a leftover file isn't worth an error.
    for (const r of results) if (r.status === 'rejected') console.warn('Left a picture behind:', r.reason);
  }

  private changeIndex(change: (all: RecipeSummary[]) => RecipeSummary[], first?: Promise<StoredObject | null>): Promise<RecipeSummary[]> {
    return updateJson(this.store, INDEX, () => this.readAll(), change, first);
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
