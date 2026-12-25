'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { hasTimerUp } from '@/lib/client/cooking';
import { APP_NAME, duration, hostOf, looksLikeLink } from '@/lib/format';
import type { RecipeSummary } from '@/lib/types';
import { Brand } from './Brand';
import { FilterMenu, type Choice } from './FilterMenu';
import { AddPhotos, DropPhotos, PhotoProgress } from './AddPhotos';
import { Tabs } from './Tabs';
import { EVERYTHING, useLibrary, type SortKey, type View } from './Library';

const TIMES = [
  { value: 15, label: '15 min or less' },
  { value: 30, label: '30 min or less' },
  { value: 60, label: '1 hour or less' },
];

type Row = RecipeSummary & { hit: string };
type Filters = Pick<View, 'categories' | 'sources' | 'maxMinutes'>;

/** The recipes that fit. `hit` is the ingredient a search found, when the name doesn't say why it's there. */
function matching(recipes: RecipeSummary[], { categories, sources, maxMinutes }: Filters, query: string): Row[] {
  return recipes.flatMap((r) => {
    if (categories.length && !categories.includes(r.category)) return [];
    if (sources.length && !sources.includes(r.source)) return [];
    if (maxMinutes && !(r.minutes && r.minutes <= maxMinutes)) return [];
    if (!query || [r.title, r.source, r.category].some((text) => text.toLowerCase().includes(query))) return [{ ...r, hit: '' }];
    const ingredient = r.ingredients.find((i) => i.toLowerCase().includes(query));
    return ingredient ? [{ ...r, hit: ingredient.split(',')[0] }] : [];
  });
}

function sorted(rows: Row[], { sort, direction }: View): Row[] {
  const compare = (a: Row, b: Row) => {
    // Recipes without a time or source go last whichever way the column is sorted.
    if (!a[sort] || !b[sort]) return Number(!a[sort]) - Number(!b[sort]);
    return direction * (sort === 'minutes' ? a.minutes - b.minutes : a[sort].localeCompare(b[sort]));
  };
  return rows.sort((a, b) => compare(a, b) || a.title.localeCompare(b.title));
}

/** Every category or source there is, with how many of the recipes that fit so far are in it. */
function choicesOf(all: RecipeSummary[], fitting: RecipeSummary[], key: 'category' | 'source'): Choice[] {
  const counts = new Map(all.filter((r) => r[key]).map((r) => [r[key], 0]));
  for (const r of fitting) if (r[key]) counts.set(r[key], counts.get(r[key])! + 1);
  return [...counts].map(([value, count]) => ({ value, label: value, count })).sort((a, b) => a.label.localeCompare(b.label));
}

const toggled = (list: string[], value: string) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

export function RecipeList() {
  const router = useRouter();
  const { recipes, loadError, reload, view, setView, importing, importError, importLink, clearImportError, cooks, now } = useLibrary();
  const all = recipes ?? [];
  useEffect(() => {
    document.title = APP_NAME;
  }, []);
  // On a home screen there is no reload button, and the app can stay open for days.
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [reload]);

  const link = looksLikeLink(view.query) ? view.query : '';
  const query = link ? '' : view.query.trim().toLowerCase();
  const { rows, filters, categories, times, sources } = useMemo(() => {
    const every = recipes ?? [];
    // A filter can outlive the last recipe in it; then it no longer applies.
    const filters: Filters = {
      categories: view.categories.filter((c) => every.some((r) => r.category === c)),
      sources: view.sources.filter((s) => every.some((r) => r.source === s)),
      maxMinutes: view.maxMinutes,
    };
    // Each menu counts what the other filters leave.
    const anyTime = matching(every, { ...filters, maxMinutes: 0 }, query);
    return {
      filters,
      rows: sorted(matching(every, filters, query), view),
      categories: choicesOf(every, matching(every, { ...filters, categories: [] }, query), 'category'),
      sources: choicesOf(every, matching(every, { ...filters, sources: [] }, query), 'source').sort((a, b) => b.count - a.count),
      times: TIMES.map((t) => ({ value: String(t.value), label: t.label, count: anyTime.filter((r) => r.minutes && r.minutes <= t.value).length })),
    };
  }, [recipes, view, query]);
  const narrowed = !!query || filters.categories.length > 0 || filters.sources.length > 0 || filters.maxMinutes > 0;

  const cooking = all.filter((r) => cooks[r.id]).map((r) => ({
    ...r,
    up: hasTimerUp(cooks[r.id], now),
    done: Object.keys(cooks[r.id].done).length,
    total: cooks[r.id].total ?? r.stepCount,
  }));

  const heading = (key: SortKey, label: string) => (
    <button
      className={key === 'title' ? undefined : `col-${key}`}
      onClick={() => setView({ sort: key, direction: view.sort === key && view.direction === 1 ? -1 : 1 })}
      aria-label={`Sort by ${label.toLowerCase()}`}
    >
      {label}
      {view.sort === key && (view.direction === 1 ? ' ↑' : ' ↓')}
    </button>
  );

  return (
    <main className="page full">
      <header className="top">
        <Brand />
        <Tabs at="recipes" />
        <form
          className="find"
          onSubmit={(e) => {
            e.preventDefault();
            if (link) importLink(link);
            else if (query && rows[0]) router.push(`/recipes/${rows[0].id}`);
          }}
        >
          <label htmlFor="find" className="hidden">Search recipes or paste a link</label>
          <input
            id="find"
            className="field"
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            placeholder="Search, or paste a link to add"
            value={view.query}
            disabled={importing !== null}
            onChange={(e) => {
              setView({ query: e.target.value });
              if (importError) clearImportError();
            }}
            onPaste={(e) => {
              const text = e.clipboardData.getData('text');
              if (!looksLikeLink(text)) return;
              e.preventDefault();
              setView({ query: text.trim() });
              importLink(text.trim());
            }}
          />
        </form>
        {all.length > 0 && (
          <div className="filters">
            {(categories.length > 1 || filters.categories.length > 0) && (
              <FilterMenu label="Category" choices={categories} picked={filters.categories} onPick={(c) => setView({ categories: toggled(filters.categories, c) })} />
            )}
            <FilterMenu label="Time" choices={times} picked={filters.maxMinutes ? [String(filters.maxMinutes)] : []} onPick={(t) => setView({ maxMinutes: Number(t) === filters.maxMinutes ? 0 : Number(t) })} />
            {(sources.length > 1 || filters.sources.length > 0) && (
              <FilterMenu label="Source" choices={sources} picked={filters.sources} onPick={(s) => setView({ sources: toggled(filters.sources, s) })} />
            )}
          </div>
        )}
        <AddPhotos />
        <Link className="action" href="/recipes/new">New recipe</Link>
        <Link className="action settings-link" href="/settings" aria-label="Settings">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="3" /><circle cx="8" cy="17" r="3" />
          </svg>
        </Link>
      </header>
      <PhotoProgress />
      <DropPhotos />
      {importing && (
        <div className="importing">
          <div className="importing-title">Adding a recipe from {importing.host}</div>
          <div
            className="progress"
            role="progressbar"
            aria-label="Adding the recipe"
            aria-valuenow={Math.round(importing.fraction * 100)}
          >
            <div style={{ width: `${importing.fraction * 100}%` }} />
          </div>
          <div className="small" role="status">{importing.stage}</div>
        </div>
      )}
      {importError && (
        <div role="alert" className="notice">
          <span className="error">{importError.message}</span>{' '}
          <Link className="action" href={`/recipes/new?link=${encodeURIComponent(importError.link)}`}>Type it in instead</Link>
        </div>
      )}

      {cooking.length > 0 && (
        <div className="cooking">
          {cooking.map((r) => (
            <Link key={r.id} href={`/recipes/${r.id}`}>
              <span><span className="small">Cooking now</span> {r.title}</span>
              <span className={r.up ? 'small timer' : 'small'}>{r.up ? 'Time’s up' : `${r.done} of ${r.total} done`}</span>
            </Link>
          ))}
        </div>
      )}

      {link && !importing && !importError && (
        <button className="row import" onClick={() => importLink(link)}>Import from {hostOf(link)}</button>
      )}

      {loadError && !recipes && (
        <div className="blank" role="alert">{loadError} <button className="action" onClick={reload}>Try again</button></div>
      )}
      {recipes?.length === 0 && !link && (
        <div className="blank">No recipes yet. Paste a link above, add photos of your recipes, or write your own.</div>
      )}
      {all.length > 0 && !link && (
        <>
          <div className="row headings">
            <span className="col-title">
              {heading('title', 'Name')}
              <span role="status">{narrowed ? `${rows.length} of ${all.length}` : `${all.length} ${all.length === 1 ? 'recipe' : 'recipes'}`}</span>
              {narrowed && <button className="action" onClick={() => setView({ ...EVERYTHING, sort: view.sort, direction: view.direction })}>Clear filters</button>}
            </span>
            {heading('category', 'Category')}{heading('source', 'Source')}{heading('minutes', 'Time')}
          </div>
          {rows.map((r) => (
            <Link key={r.id} className="row" href={`/recipes/${r.id}`} prefetch={false}>
              <span className="col-title">{r.title} {r.hit && <span className="small">{r.hit}</span>}</span>
              <span className="col-category">{r.category}</span>
              <span className="col-source">{r.source}</span>
              <span className="col-minutes">{duration(r.minutes)}</span>
            </Link>
          ))}
          {rows.length === 0 && <div className="row none">No recipes match.</div>}
        </>
      )}
    </main>
  );
}
