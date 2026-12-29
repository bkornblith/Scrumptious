'use client';

import { useEffect, useMemo, useRef } from 'react';
import { hasTimerUp } from '@/lib/client/cooking';
import { useGlide } from '@/lib/client/motion';
import { go } from '@/lib/client/navigate';
import { APP_NAME, duration, hostOf, looksLikeLink } from '@/lib/format';
import { allPicked, guessFilter, matching, toggled, type Filters, type Row } from '@/lib/filter';
import { Blank } from './Blank';
import { Brand } from './Brand';
import { ConfirmButton } from './ConfirmButton';
import { DropPhotos, PhotoProgress } from './AddPhotos';
import { AddRecipe, WaysToAdd } from './AddRecipe';
import { SearchField } from './SearchField';
import { SettingsLink } from './SettingsLink';
import { Tabs } from './Tabs';
import { EVERYTHING, useLibrary, type SortKey, type View } from './Library';
import { Link } from './Link';
import { useHold } from './useHold';

function sorted(rows: Row[], { sort, direction }: View): Row[] {
  const compare = (a: Row, b: Row) => {
    // Recipes without a time or source go last whichever way the column is sorted.
    if (!a[sort] || !b[sort]) return Number(!a[sort]) - Number(!b[sort]);
    return direction * (sort === 'minutes' ? a.minutes - b.minutes : a[sort].localeCompare(b[sort]));
  };
  return rows.sort((a, b) => compare(a, b) || a.title.localeCompare(b.title));
}

export function RecipeList() {
  const { recipes, loadError, reload, view, setView, importing, importError, importLink, clearImportError, cooks, setCook, now, remove } = useLibrary();
  const all = recipes ?? [];
  const { hold } = useHold({ verb: 'delete', onOne: remove });
  // The list makes way for what appears above it, such as an import.
  const list = useRef<HTMLDivElement>(null);
  useGlide(list);
  useEffect(() => {
    document.title = APP_NAME;
  }, []);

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
    timed: Object.keys(cooks[r.id].timers).length > 0,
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
    <main className="page full" {...hold}>
      <header className="top">
        <Brand />
        <Tabs at="recipes" />
        <form
          className="find"
          onSubmit={(e) => {
            e.preventDefault();
            if (link) importLink(link);
            else if (query && rows[0]) go(`/recipes/${rows[0].id}`);
          }}
        >
          <label htmlFor="find" className="hidden">Search recipes</label>
          <SearchField
            value={view.query}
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
            <div key={r.id} className="cooking-row">
              <Link href={`/recipes/${r.id}`}>
                <span><span className="small">Cooking now</span> {r.title}</span>
                <span className={r.up ? 'small timer' : 'small'}>{r.up ? 'Time’s up' : `${r.done} of ${r.total} done`}</span>
              </Link>
              {/* As on the recipe itself: it only asks when there is progress to lose. */}
              {r.done < r.total && (r.done > 0 || r.timed)
                ? <ConfirmButton className="action" label="Stop" name={`Stop cooking ${r.title}`} question="Lose your progress?" confirm="Stop" onConfirm={() => setCook(r.id, null)} />
                : <button className="action" aria-label={`${r.done < r.total ? 'Stop' : 'Finish'} cooking ${r.title}`} onClick={() => setCook(r.id, null)}>{r.done < r.total ? 'Stop' : 'Finish'}</button>}
            </div>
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
        <Blank drawing="pot" title="No recipes yet" hint="Add your first one to wake up the pot.">
          <div className="panel first"><WaysToAdd /></div>
        </Blank>
      )}
      {all.length > 0 && (
        <div ref={list}>
          <div className="row headings">
            <span className="col-title">
              {heading('title', 'Name')}
              <span role="status">{narrowed ? `${rows.length} of ${all.length}` : `${all.length} ${all.length === 1 ? 'recipe' : 'recipes'}`}</span>
              {narrowed && <button className="action" onClick={() => setView({ ...EVERYTHING, sort: view.sort, direction: view.direction })}>Clear filters</button>}
            </span>
            {heading('category', 'Category')}{heading('source', 'Source')}{heading('minutes', 'Time')}
          </div>
          {rows.map((r) => (
            <div key={r.id} className="row recipe" data-hold={r.id}>
              <span className="col-title"><Link href={`/recipes/${r.id}`}>{r.title}</Link> {r.hit && <span className="small">{r.hit}</span>}</span>
              <span className="col-category">{r.category}</span>
              <span className="col-source">{r.source}</span>
              <span className="col-minutes">{duration(r.minutes)}</span>
            </div>
          ))}
          {rows.length === 0 && <div className="row none">No recipes match.</div>}
        </div>
      )}
    </main>
  );
}
