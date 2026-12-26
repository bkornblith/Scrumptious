'use client';

import { useEffect, useState } from 'react';
import { store } from '@/lib/client/store';
import type { Recipe } from '@/lib/types';
import { useLibrary } from './Library';

/** The recipe with this id. It is nearly always on the device; if not, it is asked for. */
export function useRecipe(id: string): { recipe?: Recipe; error: string } {
  const recipe = useLibrary().copies[id];
  const [error, setError] = useState('');
  const missing = !recipe;
  useEffect(() => {
    if (!missing) return;
    let current = true;
    setError('');
    store.fetchOne(id).catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [id, missing]);
  return { recipe, error };
}
