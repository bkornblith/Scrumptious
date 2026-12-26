'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { hasTimerUp } from '@/lib/client/cooking';
import { APP_NAME, duration, hostOf, looksLikeLink } from '@/lib/format';
import { allPicked, guessFilter, labelOf, matching, picked, timeFilter, toggled, type Filter, type Filters, type Row } from '@/lib/filter';
import { Brand } from './Brand';
import { DropPhotos, PhotoProgress, useAddPhotos } from './AddPhotos';
import { AddRecipe, WaysToAdd } from './AddRecipe';
import { SearchField } from './SearchField';
import { SettingsLink } from './SettingsLink';
import { Tabs } from './Tabs';
import { EVERYTHING, useLibrary, type SortKey, type View } from './Library';

function sorted(rows: Row[], { sort, direction }: View): Row[] {
  const compare = (a: Row, b: Row) => {
    // Recipes without a time or source go last whichever way the column is sorted.
    if (!a[sort] || !b[sort]) return Number(!a[sort]) - Number(!b[sort]);
    return direction * (sort === 'minutes' ? a.minutes - b.minutes : a[sort].localeCompare(b[sort]));
  };
  return rows.sort((a, b) => compare(a, b) || a.title.localeCompare(b.title));
}

export function RecipeList() {
  const router = useRouter();
  const { recipes, loadError, reload, view, setView, importing, importError, importLink, clearImportError, cooks, now } = useLibrary();
  const addPhotos = useAddPhotos();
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
  const typed = link ? '' : view.query.trimStart(); // The space after a word matters: that word is finished.
  const { rows, filters, guess } = useMemo(() => {
    const every = recipes ?? [];
    // A filter can outlive the last recipe in it; then it no longer applies.
    const filters: Filters = {
      categories: view.categories.filter((c) => every.some((r) => r.category === c)),
      sources: view.sources.filter((s) => every.some((r) => r.source === s)),
      maxMinutes: view.maxMinutes,
    };
    const guess = guessFilter(every, filters, typed);
    return { filters, guess, rows: sorted(matching(every, filters, query, guess), view) };
  }, [recipes, view, query, typed]);
  const tags = allPicked(filters);
  const narrowed = !!query || tags.length > 0;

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

  /** A value in the list, which filters by itself when clicked. */
  const value = (key: SortKey, text: string, filter: Filter | null) => (
    <span className={`col-${key}`}>
      {filter ? <button aria-pressed={picked(filters, filter)} aria-label={`Filter by ${labelOf(filter)}`} onClick={() => setView(toggled(filters, filter))}>{text}</button> : text}
    </span>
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
          <label htmlFor="find" className="hidden">Search recipes</label>
          <SearchField
            value={view.query}
            disabled={importing !== null}
            tags={tags}
            guess={guess}
            onTake={({ filter, before }) => setView({ ...toggled(filters, filter), query: before && `${before} ` })}
            onDrop={(filter) => setView(toggled(filters, filter))}
            onChange={(text) => {
              setView({ query: text });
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
        <AddRecipe />
        <SettingsLink />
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
        <div className="panel first">
          <h2>No recipes yet. Add your first one</h2>
          <WaysToAdd addPhotos={addPhotos} />
        </div>
      )}
      {all.length > 0 && (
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
            <div key={r.id} className="row recipe">
              <span className="col-title"><Link href={`/recipes/${r.id}`} prefetch={false}>{r.title}</Link> {r.hit && <span className="small">{r.hit}</span>}</span>
              {value('category', r.category, r.category ? { kind: 'category', value: r.category } : null)}
              {value('source', r.source, r.source ? { kind: 'source', value: r.source } : null)}
              {value('minutes', duration(r.minutes), timeFilter(r.minutes))}
            </div>
          ))}
          {rows.length === 0 && <div className="row none">No recipes match.</div>}
        </>
      )}
    </main>
  );
}
