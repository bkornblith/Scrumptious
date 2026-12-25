import { expect, it } from 'vitest';
import { placeOnSheets, type Piece } from '@/lib/sheets';

const size = { pitch: 800, height: 786, head: 32, foot: 48 };
const stack = (heights: number[], top = 0): Piece[] => heights.map((h) => ({ top, bottom: (top += h) }));
/** Where each piece ends up. */
const placed = (pieces: Piece[], gaps: number[]) => {
  let moved = 0;
  return pieces.map((p, i) => [p.top + (moved += gaps[i]), p.bottom + moved]);
};

it('leaves a short page on one sheet', () => {
  expect(placeOnSheets([stack([300, 300])], size)).toMatchObject({ gaps: [[0, 0]], sheets: 1 });
});

it('starts a new sheet with whatever does not fit, and cuts nothing', () => {
  const pieces = stack(Array(40).fill(96));
  const { gaps, sheets } = placeOnSheets([pieces], size);
  expect(sheets).toBe(6);
  for (const [top, bottom] of placed(pieces, gaps[0]).slice(0, -1)) {
    expect(Math.floor(top / 800)).toBe(Math.floor(bottom / 800));
    if (top >= 800) expect(top % 800).toBeGreaterThanOrEqual(32);
    expect(bottom % 800).toBeLessThanOrEqual(738);
  }
});

it('places columns side by side on the same sheets', () => {
  const { gaps, sheets } = placeOnSheets([stack([400, 400, 200]), stack([100, 100])], size);
  expect(gaps).toEqual([[0, 432, 0], [0, 0]]);
  expect(sheets).toBe(2);
});

it('makes the last sheet longer instead of starting one for a few lines', () => {
  expect(placeOnSheets([stack([600, 200])], size)).toMatchObject({ gaps: [[0, 0]], sheets: 1 });
  expect(placeOnSheets([stack([600, 300])], size)).toMatchObject({ gaps: [[0, 232]], sheets: 2 });
});
