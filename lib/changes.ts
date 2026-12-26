import { changed } from './groceries';
import { summarize } from './recipe';
import type { GroceryChange, GroceryItem, Recipe, RecipeSummary, Settings } from './types';

/** Something done on this device that the server may not have yet. Each can be sent twice without harm. */
export type Change =
  | { kind: 'save'; recipe: Recipe }
  | { kind: 'remove'; id: string }
  | { kind: 'groceries'; change: GroceryChange }
  | { kind: 'settings'; settings: Settings };

/** What the server last said. Null until it is known. */
export type Saved = {
  list: RecipeSummary[] | null;
  /** The whole recipes this device has. */
  copies: Record<string, Recipe>;
  groceries: GroceryItem[] | null;
  settings: Settings | null;
};

export const NOTHING: Saved = { list: null, copies: {}, groceries: null, settings: null };

export const without = <T>(all: Record<string, T>, id: string): Record<string, T> => {
  const { [id]: _, ...rest } = all;
  return rest;
};

export function withRecipe(saved: Saved, recipe: Recipe): Saved {
  return {
    ...saved,
    list: saved.list && [summarize(recipe), ...saved.list.filter((r) => r.id !== recipe.id)],
    copies: { ...saved.copies, [recipe.id]: recipe },
  };
}

export const withoutRecipe = (saved: Saved, id: string): Saved => ({ ...saved, list: saved.list && saved.list.filter((r) => r.id !== id), copies: without(saved.copies, id) });

/** What things look like once a change is made. */
export function apply(saved: Saved, change: Change): Saved {
  switch (change.kind) {
    case 'save': return withRecipe(saved, change.recipe);
    case 'remove': return withoutRecipe(saved, change.id);
    case 'groceries': return { ...saved, groceries: changed(saved.groceries ?? [], change.change) };
    case 'settings': return { ...saved, settings: change.settings };
  }
}

/** The recipes this device has no copy of, or an old one. */
export const outdated = ({ list, copies }: Saved): string[] =>
  (list ?? []).filter((r) => !copies[r.id] || copies[r.id].version !== r.version).map((r) => r.id);

/** Takes in the server's list, and lets go of copies of recipes that are gone. */
export function withAnswer(saved: Saved, answer: { recipes: RecipeSummary[]; groceries: GroceryItem[]; settings: Settings }): Saved {
  const here = new Set(answer.recipes.map((r) => r.id));
  return {
    list: answer.recipes,
    copies: Object.fromEntries(Object.entries(saved.copies).filter(([id]) => here.has(id))),
    groceries: answer.groceries,
    settings: answer.settings,
  };
}
