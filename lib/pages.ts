const PAGES = ['/', '/groceries', '/photos', '/recipes/new', '/settings', '/settings/recipes', '/settings/appearance', '/settings/account', '/settings/users'];
const RECIPE = /^\/recipes\/([a-z0-9-]{8,40})(\/edit)?$/;

/** The recipe in an address, and whether it is being edited. */
export function recipeAt(path: string): { id: string; edit: boolean } | null {
  const found = path.match(RECIPE);
  return found && { id: found[1], edit: !!found[2] };
}

export const isPage = (path: string): boolean => PAGES.includes(path) || recipeAt(path) !== null;
/** Those with an address that never changes. */
export const FIXED_PAGES = PAGES;
/** What the server sends for every recipe, and for editing one: the same page, which finds the recipe on the device. */
export const ANY_RECIPE = ['/recipes/any-recipe', '/recipes/any-recipe/edit'];
