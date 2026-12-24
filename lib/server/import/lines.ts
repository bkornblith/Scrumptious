import { lengthsIn, OVERNIGHT, OVERNIGHT_RE } from '../../times';
import type { NoteKind } from '../../types';

/** What a line of a recipe is: something to do, a wait that needs nobody, or a note. */
export type Label = 'do' | 'wait' | NoteKind;

const PASSIVE = /\b(simmer|bake|baking|roast|chill|refrigerat\w*|freeze|rest|resting|rise|proof|marinat\w*|soak|cool|stand(?! mix)|sit|steep|braise|ferment\w*|pressure cook|high pressure|low pressure|slow cook|manual|set time|vent\w*|program|(?:in|into|to) the (?:oven|fridge|refrigerator|freezer))\b/gi;
const ACTIVE = /\b(stir|whisk|knead|mix|beat|saut[eé]|toss|turn|flip|cream|swirl|fry|sear|brown|cook|boil|broil|grill|blend|process|pulse|preheat|heat|microwave|toast|reduce|steam|blanch|poach)\b/gi;
const NOT_A_WAIT = /^\s*(before|ahead|in advance|per side|on each side|each side|a side)/i;
const OCCASIONALLY = /\b\w+ing (occasionally|halfway|once|from time to time|now and then)[^,.;]*/gi;
const BUSY = /\b(stirring|whisking|tossing|beating|turning|basting) (often|constantly|frequently|continuously|regularly)|\b(constantly|continuously) (stir|whisk)|\bknead\b/i;

const lastOf = (re: RegExp, text: string) => [...text.matchAll(re)].at(-1)?.index ?? -1;

/** How long a line has you wait with nothing to do, or 0. The verb nearest before a time decides whose time it is. */
export function waitIn(text: string): number {
  if (BUSY.test(text)) return 0;
  const plain = text.replace(OCCASIONALLY, (m) => ' '.repeat(m.length));
  for (const t of lengthsIn(plain)) {
    const before = plain.slice(0, t.at);
    if (t.upTo || NOT_A_WAIT.test(plain.slice(t.end)) || /\b(last|final|first|every)\s+$/i.test(before)) continue;
    const active = lastOf(ACTIVE, before);
    const passive = lastOf(PASSIVE, before);
    if (passive > active) return t.minutes;
    if (passive < 0 && active < 0 && /\b(let|cover|leave|set aside)\b/i.test(before)) return t.minutes;
    if (active >= 0 && /^(cook|boil|steam|poach)/i.test(before.slice(active)) && t.minutes >= 15) return t.minutes;
  }
  return OVERNIGHT_RE.test(plain) && lastOf(PASSIVE, plain) >= 0 ? OVERNIGHT : 0;
}

/** The first length of time in a line, leaving out limits such as "up to 5 days". */
export function minutesIn(line: string): number {
  return lengthsIn(line).find((t) => !t.upTo)?.minutes ?? 0;
}

const AHEAD = /\b(do ahead|make[- ]ahead|ahead of time|in advance|days? ahead|can be (made|prepared|assembled))\b/i;
const STORAGE = /\b(leftovers|stays? fresh|will keep (for|well|in|up)|keeps? (well|best|for)|stor(e|ed|ing)\b|for up to \w+ (days?|weeks?|months?))/i;
const REMARK = /^\(|\b(I|I[’']m|we[’']re|my)\b|^(it[’']s|this|these|there[’']s|the (centers?|\w+ will)|even if|don[’']t|do not worry|for (crispier|easy)|note|tip|if you)\b/i;
const COMMAND = /^(then |next,? |now |finally,? |meanwhile,? |carefully |gently |lightly )?(add|bake|stir|pour|place|remove|heat|preheat|serve|combine|mix|whisk|fold|cook|simmer|transfer|sprinkle|season|spread|roll|rinse|tip|cover|drain|reduce|return|melt|brush|divide|let|refrigerate|chill|cut|slice|top|garnish|spoon|line|grease|roast|bring|set|knead|beat|toss|press|dip|fry|sear|saut[eé]|warm|whip|blend|cream|put|shape|scrape|sift|squeeze|drizzle|scatter|arrange|scoop|mash|pat|dust|flip|turn|brown|boil|steam|peel|soak|rub|grate|wrap|chop|mince|dice) (?!:)/i;
const OPTIONAL = /\b(if (you|desired|using)|optional|instead)\b/i;
/** Lines that only talk about time: how long something may take, or what to do with leftovers. */
const ABOUT_TIME = /^depending on\b|\b(can|may|might|could) (also )?take\b|^(the )?(cook|cooking|baking|total|prep|chill|chilling|setting|rising) times? (is|are|will|may|can|depends?|varies)\b/i;
const REHEAT = /\breheat(ed|ing)?\b/i;
const FROM_COLD = /\b(thaw|leftovers?|frozen|microwave)\b/i;
const THAW = /^(to )?(thaw|defrost|reheat)\b/i;

const SERVING = /^\W*((then|finally|now),? )?(serve|enjoy|dig in|bon app[eé]tit)\b/i;
const ALSO_DOES = /\b(and|then|,) (then )?(add|bake|stir|pour|place|remove|heat|combine|mix|whisk|fold|cook|simmer|transfer|sprinkle|season|spread|drain|melt|brush|divide|refrigerate|chill|cut|slice|garnish|spoon|drizzle|scatter|squeeze|toss|carve|dust|ladle|top) /i;
const NOTHING_TO_SAY = /^\W*((then|finally|now),? )?(serve|enjoy|dig in|bon app[eé]tit)( (hot|warm|cold|chilled|immediately|right away|straight away|at once|it|and|now|with|enjoy|serve|your|the|this|meal|dish|food))*\W*$/i;

/** A line that only says to serve or enjoy. It isn't a step: there is nothing to make. */
export const onlyServes = (line: string) => SERVING.test(line) && !ALSO_DOES.test(line);
/** "Serve." or "Enjoy!", as opposed to a suggestion such as "Serve with lime wedges". */
export const saysNothing = (line: string) => NOTHING_TO_SAY.test(line);

function guessLabel(line: string): Label {
  if (AHEAD.test(line)) return 'ahead';
  if (STORAGE.test(line) && !/^let /i.test(line)) return 'storage';
  if (REMARK.test(line) && (line.startsWith('(') || !COMMAND.test(line))) return 'tip';
  return 'do';
}

/** What a line from a page's own notes is. Notes are never steps. */
export function noteKind(text: string): NoteKind {
  if (/^\W*(make[- ]?ahead|do ahead|prep ahead)\b/i.test(text)) return 'ahead';
  if (/^\W*(stor(age|e|ing)|leftovers?|freez(e|ing|er)|to freeze|reheat(ing)?|to reheat)\b/i.test(text)) return 'storage';
  const label = guessLabel(text);
  return label === 'ahead' || label === 'storage' ? label : 'tip';
}

/**
 * Whether the AI's answer could matter. A line that starts with a command stays
 * a step whatever the AI says, so it is only asked when a time in it may be a wait.
 */
export function isUnsure(line: string): boolean {
  if (onlyServes(line) || guessLabel(line) !== 'do') return false;
  if (!COMMAND.test(line) || OPTIONAL.test(line)) return true;
  return minutesIn(line) >= 5 && !waitIn(line) && !BUSY.test(line);
}

/**
 * Settles what each line is, from the AI's answers where there are any. When
 * they disagree about a plain instruction, it stays a step.
 */
export function settle(lines: string[], answers: (Label | undefined)[]): { label: Label; minutes: number }[] {
  const settled: { label: Label; minutes: number }[] = [];
  lines.forEach((line, i) => {
    const guess = guessLabel(line);
    let label = answers[i] ?? guess;
    if (label !== 'do' && label !== 'wait' && guess === 'do' && COMMAND.test(line) && !OPTIONAL.test(line)) label = 'do';
    if (onlyServes(line) && (label === 'do' || label === 'wait')) label = 'tip';
    else if ((REHEAT.test(line) && FROM_COLD.test(line)) || (THAW.test(line) && settled.at(-1)?.label === 'storage')) label = 'storage';
    else if (ABOUT_TIME.test(line) && (label === 'do' || label === 'wait')) label = 'tip';

    if (label !== 'do' && label !== 'wait') {
      settled.push({ label, minutes: 0 });
      return;
    }
    // The time is always read from the text. The AI only says whether it is a wait.
    const wait = waitIn(line) || (label === 'wait' && !BUSY.test(line) ? minutesIn(line) : 0);
    settled.push(wait ? { label: 'wait', minutes: wait } : { label: 'do', minutes: minutesIn(line) });
  });
  return settled;
}

const NEW_ACTION = /, then (?=(?:transfer|chill|refrigerate|bake|simmer|let|cover|rest|freeze|roast)\b)|; (?=(?:let|cover|chill|bake|simmer|rest|refrigerate|roast)\b)/i;
const ABBREVIATION = /\b(tsp|tbsp|oz|lb|lbs|approx|vs)\.$/i;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Splits a paragraph into lines of one action or one remark each, to tell what is in it. A remark in brackets between sentences is its own line. */
export function linesOf(paragraph: string): string[] {
  const sentences: string[] = [];
  let depth = 0;
  let current = '';
  const cut = () => {
    if (current.trim()) sentences.push(current.trim());
    current = '';
  };
  for (let i = 0; i < paragraph.length; i += 1) {
    const c = paragraph[i];
    if (c === '(') {
      if (!depth && /[.!?]\s*$/.test(current)) cut();
      depth += 1;
    }
    current += c;
    if (c === ')') depth = Math.max(0, depth - 1);
    const ends = !depth && /[.!?]\)?$/.test(current) && /^(\s+["“(]?[A-Z0-9]|\s*$)/.test(paragraph.slice(i + 1));
    if (ends && !ABBREVIATION.test(current)) cut();
  }
  cut();
  return sentences.flatMap((s) => (s.startsWith('(') ? [s] : s.split(NEW_ACTION).map(capital)));
}
