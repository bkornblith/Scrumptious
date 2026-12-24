import type { Note, Step } from '../../types';
import { guessStarts } from './guess';
import { linesOf, noteKind, saysNothing, settle, type Label } from './lines';

/** `pictureOf` says whose picture a step gets: the index of a paragraph, by step key. */
export type ReadSteps = { steps: Step[]; notes: Note[]; pictureOf: Map<number, number> };

/** Points "step 4" at where the page's fourth step begins now that steps are split up. */
function renumber(text: string, firsts: (number | undefined)[], lasts: (number | undefined)[]): string {
  return text.replace(/\b(steps?) (\d+)(?:(\s*(?:-|–|to|through|and)\s*)(\d+))?\b/gi, (all, word: string, a: string, link?: string, b?: string) => {
    const from = firsts[Number(a) - 1];
    const to = b === undefined ? undefined : (/and/.test(link!) ? firsts : lasts)[Number(b) - 1];
    if (from === undefined || (b !== undefined && to === undefined)) return all;
    return `${word} ${from}${b === undefined ? '' : `${link}${to}`}`;
  });
}

/**
 * Turns the page's paragraphs into steps of one action or wait each, with tips,
 * make-ahead and storage kept beside them. Words are never changed, only the
 * numbers of steps they refer to.
 */
export async function readSteps(
  paragraphs: { text: string; picture: string }[],
  pageNotes: string[],
  ask: (lines: string[]) => Promise<(Label | undefined)[]>,
): Promise<ReadSteps> {
  const lines = paragraphs.flatMap((p, from) => linesOf(p.text).map((text) => ({ text, from })));
  const texts = lines.map((l) => l.text);
  const settled = settle(texts, await ask(texts));
  const isStep = (i: number) => settled[i].label === 'do' || settled[i].label === 'wait';
  // Better one page of odd steps than a recipe with none.
  const allNotes = !lines.some((_, i) => isStep(i));

  const found: { text: string; from: number; minutes: number; handsOff: boolean }[] = [];
  const notes: Note[] = [];
  lines.forEach((line, i) => {
    const { label, minutes } = settled[i];
    if (allNotes || label === 'do' || label === 'wait') found.push({ ...line, minutes, handsOff: label === 'wait' });
    else if (!saysNothing(line.text)) notes.push({ kind: label, text: line.text, after: found.length || null });
  });
  for (const text of pageNotes) notes.push({ kind: noteKind(text), text, after: null });

  const firsts = paragraphs.map((_, p) => found.findIndex((s) => s.from === p) + 1 || undefined);
  const lasts = paragraphs.map((_, p) => found.findLastIndex((s) => s.from === p) + 1 || undefined);
  const fix = (text: string) => renumber(text, firsts, lasts);
  const starts = guessStarts(found);
  const steps = found.map((s, i): Step => ({ key: i + 1, text: fix(s.text), minutes: s.minutes, handsOff: s.handsOff, starts: starts[i], picture: '' }));
  const pictureOf = new Map<number, number>();
  paragraphs.forEach(({ picture }, p) => {
    // A picture shows a paragraph's result. If all of it became notes, the step before gets it.
    const key = lasts[p] ?? found.findLastIndex((s) => s.from < p) + 1;
    if (picture && key && !pictureOf.has(key)) pictureOf.set(key, p);
  });
  return { steps, notes: notes.map((n) => ({ ...n, text: fix(n.text) })), pictureOf };
}
