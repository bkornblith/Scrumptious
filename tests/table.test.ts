import { describe, expect, it } from 'vitest';
import { recipeTable, shortLabel } from '@/lib/table';
import type { Step } from '@/lib/types';

const steps = (...texts: (string | [string, Partial<Step>])[]) =>
  texts.map((t, i): Step => ({ key: i + 1, minutes: 0, handsOff: false, starts: 'after', picture: '', text: typeof t === 'string' ? t : t[0], ...(typeof t === 'string' ? {} : t[1]) }));
const list = (...names: string[]) => names.map((n) => { const [name, section] = n.split(' @'); return { name, ...(section && { section }) }; });

/** The table as text: "butter | melt x1 | mix in x4". A dot is an empty cell, with its rows and columns. */
const draw = (method: Step[], ingredients: ReturnType<typeof list>) =>
  recipeTable(method, ingredients)?.rows.map((row) => row.map((c) =>
    c.kind === 'ingredient' ? ingredients[c.ingredient].name : c.kind === 'gap' ? `. ${c.rows}x${c.columns}` : `${c.label.replaceAll('\u00a0', ' ')} x${c.rows}`).join(' | '));

describe('table', () => {
  it('joins boxes up where things are combined', () => {
    const method = steps('Butter and flour an 8x8-in pan.', 'Preheat oven to 350°F.', 'Melt the butter. Mix in the sugar, vanilla and espresso.', 'Mix in the eggs.', 'Fold in the flour, cocoa and salt.', 'Bake for 30 to 40 minutes.');
    const things = list('unsalted butter', 'sugar', 'vanilla extract', 'fresh brewed espresso', 'large eggs', 'all-purpose flour', 'cocoa powder', 'table salt');
    expect(recipeTable(method, things)?.before.map((b) => b.label)).toEqual(['Butter and flour an 8x8-in pan', 'Preheat oven to 350°F']);
    expect(draw(method, things)).toEqual([
      'unsalted butter | melt x1 | mix in x4 | mix in x5 | fold in x8 | bake 30–40 min x8',
      'sugar | . 3x1', 'vanilla extract', 'fresh brewed espresso', 'large eggs | . 1x2', 'all-purpose flour | . 3x3', 'cocoa powder', 'table salt',
    ]);
  });

  it('keeps bowls apart until they meet', () => {
    expect(draw(
      steps('In a large bowl, whisk the dry ingredients.', 'In another bowl, whisk the wet ingredients.', 'Pour the wet ingredients into the dry ingredients and stir.', 'Cook 2 minutes per side.'),
      list('flour', 'salt', 'milk', 'egg'),
    )).toEqual(['flour | whisk x2 | pour, stir x4 | cook 2 min per side x4', 'salt', 'milk | whisk x2', 'egg']);
  });

  it('puts steps that happen at the same time on rows of their own', () => {
    expect(draw(
      steps('Cover the rice with water and simmer for 18 minutes.', ['Fry the onion in the oil for 8 minutes.', { starts: 'with' }], 'Stir in the coconut milk.', 'Squeeze in the lime and serve over the rice.'),
      list('basmati rice', 'coconut oil', 'onion, diced', 'coconut milk', 'lime'),
    )).toEqual(['basmati rice | cover, simmer 18 min x1 | . 1x1 | squeeze in, serve x5', 'coconut oil | fry 8 min x2 | stir in x3', 'onion, diced', 'coconut milk | . 1x1', 'lime | . 1x2']);
  });

  it('leaves out what was set aside until it comes back', () => {
    expect(draw(
      steps('Season the chicken with salt.', 'Heat the oil in a large skillet. Sear the chicken, then transfer to a plate.', 'Add the onion to the skillet and cook for 6 minutes.', 'Pour in the tomatoes, then return the chicken to the pan. Simmer for 20 minutes.'),
      list('chicken thighs', 'salt', 'olive oil', 'onion', 'crushed tomatoes'),
    )).toEqual(['chicken thighs | season x2 | sear x3 | return, simmer 20 min x5', 'salt', 'olive oil | heat x1', 'onion | add, cook 6 min x1 | pour in x2', 'crushed tomatoes | . 1x1']);
  });

  it('tells the sugar of the cake from that of the frosting', () => {
    expect(draw(
      steps('Whisk the oil and sugar in a large bowl.', 'Stir in the flour. Bake for 35 minutes.', 'In a bowl, beat the cream cheese and powdered sugar.', 'Spread the frosting over the cake.'),
      list('oil @Cake', 'sugar @Cake', 'flour @Cake', 'cream cheese @Frosting', 'powdered sugar @Frosting'),
    )).toEqual(['oil | whisk x2 | stir in, bake 35 min x3 | spread x5', 'sugar', 'flour | . 1x1', 'cream cheese | beat x2 | . 2x1', 'powdered sugar']);
  });

  it('covers every row and column exactly once', () => {
    const table = recipeTable(
      steps('Combine flour and salt in a small bowl.', 'Beat butter and sugar in a large bowl.', 'Add the eggs.', 'Gradually beat in the flour mixture.', 'Bake for 10 minutes.'),
      list('flour', 'salt', 'butter', 'sugar', 'eggs', 'parsley'),
    )!;
    const taken = table.rows.map(() => 0);
    table.rows.forEach((row, r) => row.forEach((c) => {
      const [rows, columns] = c.kind === 'ingredient' ? [1, 1] : [c.rows, c.kind === 'gap' ? c.columns : 1];
      for (let i = r; i < r + rows; i++) taken[i] += columns;
    }));
    expect(taken).toEqual(table.rows.map(() => table.columns + 1));
  });

  it('gives up rather than guess', () => {
    expect(recipeTable(steps('Do what you always do.'), list('flour', 'milk', 'egg'))).toBeNull();
    expect(recipeTable(steps('Whisk the flour and milk.'), list('flour', 'milk', 'beef', 'leek', 'honey'))).toBeNull();
    expect(recipeTable([], list('flour', 'milk'))).toBeNull();
  });

  it('says what to do in a few words', () => {
    const say = (text: string) => shortLabel(text).text.replaceAll('\u00a0', ' ');
    expect(say('Bring to a boil, then reduce the heat and simmer for 1 hour.')).toBe('bring to a boil, simmer 1 hr');
    expect(say('Beat butter, brown sugar and cream until smooth.')).toBe('beat');
    expect(say('Let the dough rise for 60 minutes.')).toBe('rise 60 min');
    expect(say('Roast at 400°F for 20 to 25 minutes.')).toBe('roast 400°F 20–25 min');
  });
});
