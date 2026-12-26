import { ingredientLine, tidyIngredient } from '../../ingredient';
import type { Ingredient } from '../../types';

/** The ingredients with only what they are in their names, and the lines that something was left out of. */
export function tidyIngredients(found: Ingredient[]): { ingredients: Ingredient[]; original: string[] } {
  const all = found.map((i) => tidyIngredient(i));
  return {
    ingredients: all.map((t) => t.ingredient),
    original: all.flatMap((t, n) => (t.cut ? [`Ingredient: ${ingredientLine(found[n])}`] : [])),
  };
}
