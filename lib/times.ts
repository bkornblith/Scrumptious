import { plainFractions } from './amounts';

/** A length of time in a text, from `at` up to `end`. `max` is the longer end of a range. */
type Length = { minutes: number; max: number; upTo: boolean; at: number; end: number };

/** How long "overnight" is taken to be. */
export const OVERNIGHT = 8 * 60;
export const OVERNIGHT_RE = /\bovernight\b/i;

const FRACTION = '[¼-¾⅐-⅞]';
const NUMBER = String.raw`(?:\d+\s*)?${FRACTION}|(?:\d+\s+)?\d+\/\d+|\d*\.?\d+|an?(?:other)?|one|two|three`;
const LENGTH = new RegExp(
  String.raw`(?:(at least|about|around|up to|another|an additional)\s+)?(?<![\w./])(${NUMBER})(?:\s*(?:-|–|—|to|or)\s*(${NUMBER}))?[\s-]*(?:more |additional |full )?(hours?|hrs?|minutes?|mins?|days?|weeks?|months?)\b`,
  'gi',
);
const MINUTES: Record<string, number> = { h: 60, m: 1, d: 1440, w: 10080, mo: 43200 };
const WORDS: Record<string, number> = { a: 1, an: 1, another: 1, one: 1, two: 2, three: 3 };

function toNumber(text: string): number {
  return WORDS[text.toLowerCase()] ?? plainFractions(text).split(/\s+/).reduce((sum, part) => {
    const [top, bottom] = part.split('/').map(Number);
    return sum + (bottom ? top / bottom : top);
  }, 0);
}

/** The lengths of time a line mentions. Of "15 to 20 minutes" it takes 15, so you check early. */
export function lengthsIn(text: string): Length[] {
  const found: Length[] = [];
  for (const m of text.matchAll(LENGTH)) {
    const unit = m[4].toLowerCase();
    // "a minute" is a figure of speech; "an hour" and "a day" are not.
    if (/^an?(other)?$/i.test(m[2]) && /^m/.test(unit)) continue;
    const inMinutes = (n: string) => Math.round(toNumber(n) * MINUTES[unit.startsWith('mo') ? 'mo' : unit[0]]);
    const minutes = inMinutes(m[2]);
    const before = found.at(-1);
    // "1 hour 30 minutes" is one length.
    if (before && before.minutes >= 60 && /^m/.test(unit) && /^,?\s*(and\s+)?$/i.test(text.slice(before.end, m.index))) {
      before.minutes += minutes;
      before.max = before.minutes;
      before.end = m.index + m[0].length;
    } else {
      found.push({ minutes, max: m[3] ? inMinutes(m[3]) : minutes, upTo: /^up to$/i.test(m[1] ?? ''), at: m.index + m[0].indexOf(m[2], m[1]?.length ?? 0), end: m.index + m[0].length });
    }
  }
  return found;
}

/** Splits a step's text around the time it takes, or null when the text doesn't say it. */
export function aroundTime(text: string, minutes: number): [before: string, time: string, after: string] | null {
  if (!minutes) return null;
  const all = lengthsIn(text).filter((t) => t.minutes === minutes || t.max === minutes);
  const found = all.find((t) => !t.upTo) ?? all[0];
  const overnight = minutes === OVERNIGHT ? OVERNIGHT_RE.exec(text) : null;
  const [at, end] = found ? [found.at, found.end] : overnight ? [overnight.index, overnight.index + overnight[0].length] : [0, 0];
  return end ? [text.slice(0, at), text.slice(at, end), text.slice(end)] : null;
}
