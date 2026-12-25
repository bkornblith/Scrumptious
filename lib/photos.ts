// What was read in photos of recipes, before it is approved. Everything is kept
// in the words of the photo: it only becomes a recipe when it is saved.

/** Something two readings of a photo disagree on. Each option is the whole line as it would then be; '' leaves the line out. */
export type Doubt = {
  list: 'ingredients' | 'steps' | 'serves' | 'time';
  at: number;
  about: string;
  /** 'which' when the readings differ, 'there' when only one of them has the line. */
  ask: 'which' | 'there';
  options: { label: string; line: string }[];
};

export type PhotoRecipe = {
  /** Empty when the photo starts in the middle of a recipe. */
  title: string;
  serves: string;
  time: string;
  /** One a line, as written. A line ending in a colon is the heading of a section. */
  ingredients: string[];
  steps: string[];
  notes: string[];
  doubts: Doubt[];
  /** Whether two readings agree on most of it. If not, the person should read it through. */
  checked: boolean;
};

/** A recipe in the list to approve. `photos` are the places of its photos, from 0. */
export type Found = { key: number; keep: boolean; photos: number[]; recipe: PhotoRecipe; /** What it was joined from, so it can be split again. */ pieces?: [Found, Found] };

const joined = (a: PhotoRecipe, b: PhotoRecipe): PhotoRecipe => ({
  title: a.title || b.title,
  serves: a.serves || b.serves,
  time: a.time || b.time,
  ingredients: [...a.ingredients, ...b.ingredients],
  steps: [...a.steps, ...b.steps],
  notes: [...a.notes, ...b.notes],
  doubts: [
    ...a.doubts,
    ...b.doubts.flatMap((d) => {
      if (d.list === 'serves' || d.list === 'time') return a[d.list] ? [] : [d];
      return [{ ...d, at: d.at + a[d.list].length }];
    }),
  ],
  checked: a.checked && b.checked,
});

export const join = (a: Found, b: Found): Found => ({ key: a.key, keep: true, photos: [...new Set([...a.photos, ...b.photos])], recipe: joined(a.recipe, b.recipe), pieces: [a, b] });

/** The recipes of all photos in order. One that starts in the middle carries on from the photo before. Keys count on from `lastKey`. */
export function gather(photos: { photo: number; recipes: PhotoRecipe[] }[], lastKey = 0): Found[] {
  const all: Found[] = [];
  let key = lastKey;
  for (const { photo, recipes } of photos) {
    recipes.forEach((recipe, n) => {
      const found: Found = { key: (key += 1), keep: true, photos: [photo], recipe };
      const before = all.at(-1);
      if (n === 0 && !recipe.title && before?.photos.includes(photo - 1)) all[all.length - 1] = join(before, found);
      else all.push(found);
    });
  }
  return all;
}

/** Settles a doubt. The line stays in its place even when it is left out, so the other doubts still point at theirs. */
export function settle(recipe: PhotoRecipe, doubt: Doubt, line: string): PhotoRecipe {
  const doubts = recipe.doubts.filter((d) => d !== doubt);
  return doubt.list === 'serves' || doubt.list === 'time'
    ? { ...recipe, [doubt.list]: line, doubts }
    : { ...recipe, [doubt.list]: recipe[doubt.list].map((old, i) => (i === doubt.at ? line : old)), doubts };
}

/** Whether there is still something only the person can say. */
export const isOpen = ({ title, doubts }: PhotoRecipe) => !title.trim() || doubts.length > 0;
