import type { Recipe } from '../types';

/** Progress through one recipe. Kept in the browser, so a reload mid-meal loses nothing. */
export type Cook = {
  done: Record<number, true>;
  /** When each running timer ends, by step key. */
  timers: Record<number, number>;
  /** How many steps the recipe has. */
  total?: number;
};
export type Cooks = Record<string, Cook>;

const KEY = 'scrumptious.cooking';

export function loadCooks(): Cooks {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Cooks;
    return Object.fromEntries(Object.entries(saved).filter(([, c]) => c?.done && c?.timers));
  } catch {
    return {};
  }
}

export function storeCooks(cooks: Cooks) {
  try {
    localStorage.setItem(KEY, JSON.stringify(cooks));
  } catch {
    // Private windows can refuse storage; cooking still works until the page closes.
  }
}

export const minutesLeft = (end: number, now: number) => Math.max(0, Math.ceil((end - now) / 60_000));
export const hasTimerUp = (cook: Cook, now: number) => Object.values(cook.timers).some((end) => end <= now);

export function toggleStep(cook: Cook, key: number): Cook {
  const done = { ...cook.done };
  const timers = { ...cook.timers };
  if (done[key]) delete done[key];
  else done[key] = true;
  delete timers[key];
  return { ...cook, done, timers };
}

/** Drops progress on steps that an edit has removed. */
export function pruneCook(cook: Cook, recipe: Recipe): Cook {
  const keep = <T,>(from: Record<number, T>) =>
    Object.fromEntries(Object.entries(from).filter(([key]) => recipe.steps.some((s) => s.key === Number(key)))) as Record<number, T>;
  return { done: keep(cook.done), timers: keep(cook.timers), total: recipe.steps.length };
}
