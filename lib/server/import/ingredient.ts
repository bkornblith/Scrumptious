import { NUMBER, plainFractions, RANGE, unitOf } from '../../amounts';
import type { Ingredient } from '../../types';

const COUNTED = /^(cloves?|slices?|sprigs?|sticks?|stalks?|heads?|bunch(es)?|pinch(es)?|dash(es)?|handfuls?|cans?|tins?|jars?|packages?|packets?|pieces?)$/i;
const measured = new RegExp(`^${RANGE}\\s*([a-zA-Z]+)\\.?$`);
const isMeasure = (text: string) => {
  const m = text.match(measured);
  return !!m && !!unitOf(m[3]);
};

/** Splits "1 ½ cups flour, sifted" into the amount and what it is. */
export function splitIngredient(line: string): Ingredient {
  const text = plainFractions(line.replace(/\s+/g, ' ').replace(/^[\s•▢□*·-]+/, ''))
    .replace(/\(\s*\(/g, '(').replace(/\)\s*\)/g, ')').replace(/\s+,/g, ',');

  const vague = text.match(/^(?:an? )?(pinch|dash|handful|splash|drizzle|knob)(?: of)? (.+)$/i);
  if (vague) return { amount: vague[1].toLowerCase(), name: vague[2] };

  const start = text.match(new RegExp(`^${RANGE}\\s*`));
  if (!start || /^[,.\d/%°-]/.test(text.slice(start[0].length))) return { amount: '', name: text };
  let amount = start[0].trim();
  let rest = text.slice(start[0].length);

  const word = rest.match(/^(fl\.? oz|[a-zA-Z]+)\b\.?\s*/i);
  const unit = word && unitOf(word[1]);
  if (word && (unit || COUNTED.test(word[1])) && rest.length > word[0].length) {
    amount += ` ${word[1]}`;
    rest = rest.slice(word[0].length);
  }

  if (unit) {
    // Many sites give a second measure: "1 cup (125 g) flour" or "500g/1lb 2oz flour".
    const inParens = rest.match(/^\(([^()]*)\)\s*/);
    const second = inParens?.[1].split(/[;,/|]/).map((s) => s.replace(/^(about|or|approx\.?)\s+/i, '').trim()).find(isMeasure);
    const slash = rest.match(new RegExp(`^/\\s*((?:${NUMBER}\\s*[a-zA-Z]+\\s*)+?)(?=\\s[a-zA-Z(])\\s*`));
    if (inParens && second) {
      amount += ` (${second})`;
      rest = rest.slice(inParens[0].length);
    } else if (slash) {
      if (isMeasure(slash[1].trim())) amount += ` (${slash[1].trim()})`;
      rest = rest.slice(slash[0].length);
    }
    const plus = rest.match(new RegExp(`^(?:plus|\\+|and)\\s+(${NUMBER}\\s*([a-zA-Z]+))\\.?\\s+`, 'i'));
    if (plus && unitOf(plus[2])) {
      amount += ` + ${plus[1]}`;
      rest = rest.slice(plus[0].length);
    }
  }
  return { amount, name: rest.replace(/^of\s+/i, '').trim() || text };
}
