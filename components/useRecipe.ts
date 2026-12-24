'use client';

import { useEffect, useState } from 'react';
import type { Recipe } from '@/lib/types';
import { useLibrary } from './Library';

/**
 * The recipe with this id: at once if it has been open before, then refreshed.
 * `fresh` says the server's copy has arrived, which editing must wait for.
 */
export function useRecipe(id: string): { recipe?: Recipe; fresh: boolean; error: string } {
  const { opened, open } = useLibrary();
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState(false);
  const recipe = opened(id);
  useEffect(() => {
    let current = true;
    setError('');
    setFresh(false);
    open(id).then(() => current && setFresh(true), (e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [id, open]);
  return { recipe, fresh, error };
}
