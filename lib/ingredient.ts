import { measureOf, NUMBER, plainFractions, readQuantity, unitOf, writeMeasure } from './amounts';
import type { Ingredient } from './types';

const hasMeasure = (text: string) => [...text.matchAll(new RegExp(`${NUMBER}[\\s-]*(fl\\.? oz|[a-zA-Z]+)`, 'g'))].some((m) => measureOf(m[1]));

/** Puts a second measure or a size after what it describes: "flour (125 g), sifted". */
const withNote = (name: string, note: string) => {
  const [, main, rest] = name.match(/^([^,]*)(.*)$/)!;
  return `${main.trim()} (${note.trim()})${rest}`;
};

/** Splits "1 ½ cups flour, sifted" into an amount, a unit and what it is. Nothing the line says is dropped. */
export function splitIngredient(line: string): Ingredient {
  const text = plainFractions(line.replace(/\s+/g, ' ').replace(/^[\s•▢□*·-]+/, ''))
    .replace(/\(\s*\(/g, '(').replace(/\)\s*\)/g, ')').replace(/\s+,/g, ',');
  const whole: Ingredient = { amount: null, unit: '', name: text };

  const vague = text.match(/^(?:an? )?(pinch|dash|handful|splash|drizzle|knob)(?: of)? (.+)$/i);
  if (vague) return { amount: null, unit: vague[1].toLowerCase(), name: vague[2] };

  // "2 x 400g tins tomatoes", "1 (14-ounce) can chickpeas", "400 g can tomatoes"
  const sized = text.match(new RegExp(`^(?:(${NUMBER})\\s*(?:x|×)?\\s+)?(\\()?(${NUMBER}[\\s-]?(?:fl\\.? oz|[a-zA-Z]+)\\.?)\\)?[\\s-]+(cans?|tins?|jars?|packages?|packets?)\\b\\s*(?:of\\s+)?(.+)$`, 'i'));
  if (sized && hasMeasure(sized[3])) {
    return { amount: readQuantity(sized[1] ?? '1')?.amount ?? 1, unit: unitOf(sized[4]) ?? '', name: withNote(sized[5], sized[3]) };
  }

  const start = readQuantity(text);
  if (!start) return whole;
  let { rest } = start;
  const word = rest.match(/^(fl\.? oz|[a-zA-Z]+)\b\.?\s*/i);
  const unit = word && rest.length > word[0].length ? unitOf(word[1]) : undefined;
  const notes: string[] = [];
  if (word && unit) {
    rest = rest.slice(word[0].length);
    if (measureOf(unit)) {
      // Many sites give a second measure: "1 cup (125 g) flour" or "500g/1lb 2oz flour".
      const second = rest.match(/^\(([^()]*)\)\s*/) ?? rest.match(new RegExp(`^/\\s*((?:${NUMBER}\\s*[a-zA-Z]+\\s*)+?)(?=\\s[a-zA-Z(])\\s*`));
      if (second && hasMeasure(second[1])) {
        notes.push(second[1].trim());
        rest = rest.slice(second[0].length);
      }
      const plus = rest.match(new RegExp(`^(?:plus|\\+|and)\\s+(${NUMBER}\\s*([a-zA-Z]+))\\.?\\s+`, 'i'));
      if (plus && measureOf(plus[2])) {
        notes.push(`plus ${plus[1]}`);
        rest = rest.slice(plus[0].length);
      }
    }
  }
  const name = rest.replace(/^of\s+/i, '').trim();
  if (!name) return whole;
  const { amount, max } = start;
  return { amount, ...(max && { max }), unit: unit ?? '', name: notes.length ? withNote(name, notes.join(', ')) : name };
}

/** An ingredient as one line that `splitIngredient` reads: "1½ cups flour, sifted". */
export const ingredientLine = (i: Ingredient) => `${writeMeasure({ ...i, exact: true })} ${i.name}`.trim();
