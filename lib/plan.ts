import type { Starts, Step } from './types';

export type Placed = { step: Step; index: number };
/** Steps that follow one another. */
export type Lane = Placed[];
/** Lanes that run at the same time. */
export type Block = Lane[];

const last = <T,>(list: T[]): T => list[list.length - 1];

/** Turns a flat list of steps into blocks of lanes that run side by side. */
export function plan(steps: Step[]): Block[] {
  const blocks: Block[] = [];
  steps.forEach((step, index) => {
    const placed = { step, index };
    const block = last(blocks);
    if (block && step.starts === 'with') {
      block.push([placed]);
      return;
    }
    const lane = block && typeof step.starts === 'number' ? block.find((l) => last(l).step.key === step.starts) : undefined;
    if (lane) lane.push(placed);
    else blocks.push([[placed]]);
  });
  return blocks;
}

/** The steps that must be finished before each step can begin, by step key. */
export function requirements(blocks: Block[]): Map<number, Placed[]> {
  const needs = new Map<number, Placed[]>();
  blocks.forEach((block, b) =>
    block.forEach((lane) =>
      lane.forEach((placed, i) => {
        needs.set(placed.step.key, i > 0 ? [lane[i - 1]] : b > 0 ? blocks[b - 1].map(last) : []);
      }),
    ),
  );
  return needs;
}

export function startOptions(steps: Step[], index: number): { value: Starts; label: string }[] {
  const block = last(plan(steps.slice(0, index)));
  if (!block) return [];
  return [
    { value: 'after', label: 'After everything above' },
    { value: 'with', label: `Same time as step ${block[0][0].index + 1}` },
    ...(block.length > 1
      ? block.map(last).map((p) => ({ value: p.step.key, label: `Right after step ${p.index + 1}` }))
      : []),
  ];
}

/** Resets any start that moving or removing steps has made impossible. */
export function repairStarts(steps: Step[]): Step[] {
  const fixed: Step[] = [];
  steps.forEach((step, i) => {
    const ok = startOptions([...fixed, step], i).some((o) => o.value === step.starts);
    fixed.push(ok ? step : { ...step, starts: 'after' });
  });
  return fixed;
}
