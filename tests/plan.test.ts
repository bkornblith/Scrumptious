import { expect, it } from 'vitest';
import { nextStep, plan, repairStarts, requirements, startOptions } from '@/lib/plan';
import type { Starts, Step } from '@/lib/types';

const step = (key: number, starts: Starts = 'after'): Step => ({ key, starts, text: `Step ${key}`, minutes: 0, handsOff: false, picture: '' });
const shape = (steps: Step[]) => plan(steps).map((b) => b.map((l) => l.map((p) => p.step.key)));
// Rice on one side; onion, spices and curry on the other; then serve.
const curry = [step(1), step(2, 'with'), step(3, 2), step(4, 3), step(5)];

it('puts overlapping steps in lanes', () => {
  expect(shape(curry)).toEqual([[[1], [2, 3, 4]], [[5]]]);
});

it('knows what each step waits for', () => {
  const needs = requirements(plan(curry));
  const keys = (k: number) => needs.get(k)?.map((p) => p.step.key);
  expect([1, 2, 4, 5].map(keys)).toEqual([[], [], [3], [1, 4]]);
});

it('finds the next step to go to', () => {
  const next = (key: number, done: number[], running: number[] = []) => nextStep(plan(curry), key, (k) => k === key || done.includes(k), (k) => running.includes(k));
  expect(next(1, [])).toBe(2);
  // The rice is still to do, unless it is simmering by itself.
  expect(next(4, [2, 3])).toBe(1);
  expect(next(4, [2, 3], [1])).toBe(5);
  expect(next(5, [2, 3, 4], [1])).toBe(1);
  // Going on from where you are, also past steps nobody ticked.
  expect(next(1, [2, 3])).toBe(4);
  expect(next(5, [1, 3, 4])).toBe(2);
  expect(next(5, [1, 2, 3, 4])).toBeUndefined();
});

it('offers only the starts that are possible', () => {
  expect(startOptions(curry, 0)).toEqual([]);
  expect(startOptions(curry, 1).map((o) => o.value)).toEqual(['after', 'with']);
  expect(startOptions(curry, 4).map((o) => o.value)).toEqual(['after', 'with', 1, 4]);
});

it('repairs starts after steps are removed', () => {
  expect(repairStarts(curry.slice(2)).map((s) => s.starts)).toEqual(['after', 'after', 'after']);
});
