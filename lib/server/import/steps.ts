import type { Note, NoteKind, Step } from '../../types';
import { guessStarts } from './guess';
import { isRelevant, isUnsure, linesOf, noteKind, saysNothing, settle, stepPointsTo, waitIn, type Label } from './lines';

/** `pictureOf` says whose picture a step gets: the index of a paragraph, by step key. */
export type ReadSteps = { steps: Step[]; notes: Note[]; pictureOf: Map<number, number> };

/** A line to label. `step` is the one it is in, counted from 0, or null for a note of the page. The rules settle those not `unsure`. */
export type Question = { text: string; step: number | null; unsure: boolean };

/** Points "step 4" at where the page's fourth step begins now that steps are split up. */
function renumber(text: string, firsts: (number | undefined)[], lasts: (number | undefined)[]): string {
  return text.replace(/\b((?:(?:through|after|until|finish(?:ing)?|complet(?:e|ing)) )?steps?) (\d+)(?:(\s*(?:-|–|to|through|and)\s*)(\d+))?\b/gi, (all, word: string, a: string, link?: string, b?: string) => {
    const from = (/^steps?$/i.test(word) || b !== undefined ? firsts : lasts)[Number(a) - 1];
    const to = b === undefined ? undefined : (/and/.test(link!) ? firsts : lasts)[Number(b) - 1];
    if (from === undefined || (b !== undefined && to === undefined)) return all;
    return `${word} ${from}${b === undefined ? '' : `${link}${to}`}`;
  });
}

/** `label` is what the page calls the step: "Make the crust". */
export type Paragraph = { text: string; picture: string; label?: string };

/** "Make the crust: Combine the crumbs…", as the page shows it. */
export const labelled = (label: string | undefined, text: string) => (label ? `${label}${/[.!?]$/.test(label) ? '' : ':'} ${text}` : text);

type Line = { text: string; from: number; label: Label; minutes: number; /** The rules are sure it is a wait. */ waits: boolean };

/** Some pages have the whole method in one paragraph or two. Those of this many sentences are cut into steps of a few. */
const BLOCK = 6;
const PER_STEP = 3;

/**
 * Groups what there is to do into steps. The page's own steps are kept. One is
 * only cut after a wait that is followed by another wait, as each needs a timer.
 * The AI's answers never cut a step.
 */
function group(lines: Line[], paragraphs: number): Line[][] {
  const groups: Line[][] = [];
  lines.forEach((line, i) => {
    const current = groups.at(-1);
    const waited = current?.some((l) => l.waits);
    const waitsAgain = lines.slice(i).some((l) => l.from === line.from && l.waits);
    const inBlock = paragraphs <= 2 && lines.filter((l) => l.from === line.from).length >= BLOCK;
    const full = waited ? waitsAgain || inBlock : inBlock && current?.length === PER_STEP;
    if (current?.[0].from === line.from && !full) current.push(line);
    else groups.push([line]);
  });
  return groups;
}

/**
 * Turns the page's paragraphs into steps, with make-ahead, storage and tips
 * kept beside them. A remark that has more to do after it in the same step stays
 * where it is. Tips that don't help to make the recipe as written are left out.
 * Words are never changed, only the numbers of steps they refer to.
 *
 * The AI is told how this works, in label.ts. Change the two together.
 */
export async function readSteps(
  paragraphs: Paragraph[],
  pageNotes: string[],
  title: string,
  ask: (lines: Question[]) => Promise<(Label | undefined)[]>,
): Promise<ReadSteps> {
  const split = paragraphs.flatMap((p, from) => linesOf(p.text).map((text) => ({ text, from })));
  const texts = split.map((l) => l.text);
  const recipe = { title, steps: texts.join(' ') };
  // The kind of each note the rules know. The AI may only drop those that are tips, or say they are about time.
  const extra = pageNotes.map((text) => ({ text, kind: noteKind(text), pointedTo: stepPointsTo(text, recipe) }))
    .filter((n) => n.kind !== 'tip' || isRelevant(n.text, recipe));
  const answers = await ask([
    ...split.map((l) => ({ text: l.text, step: l.from, unsure: isUnsure(l.text) })),
    ...extra.map((n) => ({ text: n.text, step: null, unsure: n.kind === 'tip' && !n.pointedTo })),
  ]);
  const settled = settle(texts, answers.slice(0, texts.length));
  const lines = split.map((l, i): Line => ({ ...l, ...settled[i], waits: settled[i].label === 'wait' && waitIn(l.text) > 0 }));
  const acts = (l: Line) => l.label === 'do' || l.label === 'wait';
  // Better one page of odd steps than a recipe with none.
  const allNotes = !lines.some(acts);
  const isStep = (line: Line, i: number) => allNotes || lines.slice(i).some((l) => l.from === line.from && acts(l));

  // What the page calls a step goes with the first line of it.
  lines.forEach((l, i) => {
    if (l.from !== lines[i - 1]?.from) l.text = labelled(paragraphs[l.from].label, l.text);
  });
  const found = group(lines.filter(isStep), paragraphs.length).map((all) => {
    const timed = all.find((l) => l.waits) ?? all.find((l) => l.label === 'wait') ?? all.find((l) => l.minutes > 0);
    return { lines: all, text: all.map((l) => l.text).join(' '), from: all[0].from, minutes: timed?.minutes ?? 0, handsOff: timed?.label === 'wait' };
  });

  const notes: Note[] = [];
  let after: number | null = null;
  for (const line of lines) {
    const step = found.findIndex((s) => s.lines.includes(line)) + 1;
    if (step) after = step;
    else if (line.label === 'tip' && !isRelevant(line.text, recipe)) continue;
    else if (line.label !== 'skip' && !saysNothing(line.text)) notes.push({ kind: line.label as NoteKind, text: line.text, after });
  }
  extra.forEach(({ text, kind, pointedTo }, i) => {
    const answer = kind === 'tip' && !pointedTo ? answers[texts.length + i] : undefined;
    if (answer !== 'skip') notes.push({ kind: answer === 'ahead' || answer === 'storage' ? answer : kind, text, after: null });
  });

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
