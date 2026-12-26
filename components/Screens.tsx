'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { startsAtTop, usePath } from '@/lib/client/navigate';
import { recipeAt } from '@/lib/pages';
import { GroceryList } from './GroceryList';
import { PhotoReview } from './PhotoReview';
import { EditRecipe, NewRecipe } from './RecipeEditor';
import { RecipeList } from './RecipeList';
import { RecipeView } from './RecipeView';
import { SettingsFrame } from './SettingsFrame';

/** Every page of the app. They are all here from the start, so opening one never waits for the server. */
export function Screens({ first }: { first: string }) {
  const path = usePath(first);
  useLayoutEffect(() => {
    if (startsAtTop()) window.scrollTo({ top: 0, behavior: 'instant' });
  });
  return <><Screen path={path} /><Announcer path={path} /></>;
}

function Screen({ path }: { path: string }) {
  if (path === '/groceries') return <GroceryList />;
  if (path === '/photos') return <PhotoReview />;
  if (path === '/recipes/new') return <NewRecipe />;
  if (path.startsWith('/settings')) return <SettingsFrame path={path} />;
  const recipe = recipeAt(path);
  if (recipe) return recipe.edit ? <EditRecipe id={recipe.id} /> : <RecipeView id={recipe.id} />;
  return <RecipeList />;
}

/** Tells screen readers which page has opened, as a browser does when it loads one. */
function Announcer({ path }: { path: string }) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(path);
  useEffect(() => {
    if (path === first.current) return;
    first.current = '';
    box.current!.textContent = document.title;
  }, [path]);
  return <div ref={box} className="hidden" aria-live="assertive" />;
}
