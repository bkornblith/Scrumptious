import { quantity } from '../amounts';
import { changed } from '../groceries';
import type { GroceryChange, GroceryItem } from '../types';
import { updateJson, type Storage } from './storage';

export const GROCERIES = 'groceries.json';
const MOST = 1000;

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const list = (value: unknown) => (Array.isArray(value) ? value.slice(0, MOST) : []);
const id = (value: unknown) => (typeof value === 'string' && value.length <= 700 ? value : '');

function cleanItem(value: unknown): GroceryItem[] {
  const i = (value ?? {}) as Record<string, unknown>;
  const name = text(i.name, 500);
  if (!id(i.id) || !name) return [];
  const scale = Number(i.scale);
  const recipe = text(i.recipe, 40);
  return [{ id: id(i.id), ...(recipe && { recipe }), ...quantity(i.amount, i.max), unit: text(i.unit, 40), name, scale: scale > 0 && scale <= 1000 ? scale : 1, done: i.done === true }];
}

/** Turns whatever was sent into a well-formed change. */
export function cleanChange(value: unknown): GroceryChange {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const done = raw.done && typeof raw.done === 'object' ? Object.entries(raw.done).slice(0, MOST) : [];
  return {
    put: list(raw.put).flatMap(cleanItem),
    remove: list(raw.remove).map(id).filter(Boolean),
    done: Object.fromEntries(done.filter(([key]) => id(key)).map(([key, on]) => [key, on === true])),
  };
}

export async function readGroceries(store: Storage): Promise<GroceryItem[]> {
  const found = await store.get(GROCERIES);
  return found ? JSON.parse(new TextDecoder().decode(found.body)) : [];
}

export const changeGroceries = (store: Storage, change: GroceryChange) =>
  updateJson<GroceryItem[]>(store, GROCERIES, () => [], (items) => changed(items, change).slice(0, MOST));
