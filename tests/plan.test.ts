import { expect, it } from 'vitest';
import { plan, repairStarts, requirements, startOptions } from '@/lib/plan';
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

it('offers only the starts that are possible', () => {
  expect(startOptions(curry, 0)).toEqual([]);
  expect(startOptions(curry, 1).map((o) => o.value)).toEqual(['after', 'with']);
  expect(startOptions(curry, 4).map((o) => o.value)).toEqual(['after', 'with', 1, 4]);
});

it('repairs starts after steps are removed', () => {
  expect(repairStarts(curry.slice(2)).map((s) => s.starts)).toEqual(['after', 'after', 'after']);
});
