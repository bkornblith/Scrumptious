'use client';

import { useMemo } from 'react';
import { groceryLines } from '@/lib/groceries';
import { useLibrary } from './Library';
import { Link } from './Link';

/** Switches between the recipes and the grocery list. It is in the same place on both. */
export function Tabs({ at }: { at: 'recipes' | 'groceries' }) {
  const { groceries: { items }, settings } = useLibrary();
  const left = useMemo(() => groceryLines(items ?? [], settings.measurements).filter((l) => !l.done).length, [items, settings.measurements]);
  return (
    <nav className="tabs" aria-label="Recipes or grocery list">
      <Link href="/" aria-current={at === 'recipes' ? 'page' : undefined}><span className="tab-label" data-label="Recipes">Recipes</span></Link>
      <Link href="/groceries" aria-current={at === 'groceries' ? 'page' : undefined}>
        <span className="tab-label" data-label="Grocery list">Grocery list</span>{left > 0 && <> <span className="tab-count" aria-label={`${left} to buy`}>{left}</span></>}
      </Link>
    </nav>
  );
}
