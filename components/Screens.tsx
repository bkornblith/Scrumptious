'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { startsAt, usePath } from '@/lib/client/navigate';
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
    const top = startsAt();
    if (top === null) return;
    const arrive = () => window.scrollTo({ top, behavior: 'instant' });
    arrive();
    // A page on Sketchbook's sheets is longer, once it is laid out on them.
    if (top) queueMicrotask(arrive);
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
