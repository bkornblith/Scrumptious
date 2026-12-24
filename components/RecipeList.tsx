'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo } from 'react';
import { hasTimerUp } from '@/lib/client/cooking';
import { APP_NAME, duration, hostOf, looksLikeLink } from '@/lib/format';
import type { RecipeSummary } from '@/lib/types';
import { Brand } from './Brand';
import { EVERYTHING, useLibrary, type SortKey, type View } from './Library';

const TIMES = [
  { value: 0, label: 'Any time' },
  { value: 30, label: '30 min or less' },
  { value: 60, label: '1 hour or less' },
];

type Row = RecipeSummary & { hit: string };

function matching(recipes: RecipeSummary[], view: View, category: string, source: string, query: string): Row[] {
  const rows: Row[] = [];
  for (const r of recipes) {
    if (category && r.category !== category) continue;
    if (source && r.source !== source) continue;
    if (view.maxMinutes && !(r.minutes && r.minutes <= view.maxMinutes)) continue;
    let hit = '';
    if (query && !r.title.toLowerCase().includes(query)) {
      const ingredient = r.ingredients.find((i) => i.toLowerCase().includes(query));
      if (ingredient) hit = ingredient.split(',')[0];
      else if (r.source.toLowerCase().includes(query)) hit = r.source;
      else continue;
    }
    rows.push({ ...r, hit });
  }
  const compare = (a: Row, b: Row) => {
    if (view.sort !== 'minutes') return view.direction * a[view.sort].localeCompare(b[view.sort]);
    // Recipes without a time go last whichever way the column is sorted.
    if (!a.minutes || !b.minutes) return Number(!a.minutes) - Number(!b.minutes);
    return view.direction * (a.minutes - b.minutes);
  };
  return rows.sort((a, b) => compare(a, b) || a.title.localeCompare(b.title));
}

function counted(values: string[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
}

export function RecipeList() {
  const router = useRouter();
  const { recipes, loadError, reload, view, setView, importing, importError, importLink, clearImportError, cooks, now } = useLibrary();
  const all = recipes ?? [];
  useEffect(() => {
    document.title = APP_NAME;
  }, []);
  const categories = useMemo(() => counted((recipes ?? []).map((r) => r.category)), [recipes]);
  const sources = useMemo(() => counted((recipes ?? []).map((r) => r.source)), [recipes]);
  // A filter can outlive the last recipe in it; then it no longer applies.
  const category = categories.some((c) => c.name === view.category) ? view.category : '';
  const source = sources.some((s) => s.name === view.source) ? view.source : '';

  const link = looksLikeLink(view.query) ? view.query : '';
  const query = link ? '' : view.query.trim().toLowerCase();
  const rows = useMemo(() => matching(recipes ?? [], view, category, source, query), [recipes, view, category, source, query]);

  const cooking = all.filter((r) => cooks[r.id]).map((r) => ({
    ...r,
    up: hasTimerUp(cooks[r.id], now),
    done: Object.keys(cooks[r.id].done).length,
  }));

  const heading = (key: SortKey, label: string) => (
    <button
      className={`col-${key}`}
      onClick={() => setView({ sort: key, direction: view.sort === key && view.direction === 1 ? -1 : 1 })}
      aria-label={`Sort by ${label.toLowerCase()}`}
    >
      {label}
      {view.sort === key && (view.direction === 1 ? ' ↑' : ' ↓')}
    </button>
  );
  const filter = (label: string, on: boolean, pick: Partial<View>, count?: number) => (
    <button key={label} className="nav" aria-pressed={on} onClick={() => setView(pick)}>
      <span>{label}</span>
      {count !== undefined && <span className="count">{count}</span>}
    </button>
  );

  return (
    <div className="home">
      <nav className="side" aria-label="Filters">
        <Brand />
        {cooking.length > 0 && (
          <div>
            <div className="side-label">Cooking now</div>
            {cooking.map((r) => (
              <Link key={r.id} className="nav stacked" href={`/recipes/${r.id}`}>
                <span>{r.title}</span>
                <span className={r.up ? 'small timer' : 'small'}>{r.up ? 'Time’s up' : `${r.done} of ${r.stepCount} done`}</span>
              </Link>
            ))}
          </div>
        )}
        <div>
          {filter('All recipes', !category, { category: '' }, all.length)}
          {categories.map((c) => filter(c.name, category === c.name, { category: c.name }, c.count))}
        </div>
        <div>
          <div className="side-label">Time</div>
          {TIMES.map((t) => filter(t.label, view.maxMinutes === t.value, { maxMinutes: t.value }))}
        </div>
        {sources.length > 0 && (
          <div>
            <div className="side-label">Source</div>
            {filter('Any source', !source, { source: '' })}
            {sources.map((s) => filter(s.name, source === s.name, { source: s.name }, s.count))}
          </div>
        )}
      </nav>

      <main className="page">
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
          <Link className="action" href="/recipes/new">New recipe</Link>
        </form>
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

        <div className="narrow filters">
          <select className="field" aria-label="Category" value={category} onChange={(e) => setView({ category: e.target.value })}>
            <option value="">All recipes</option>
            {categories.map((c) => <option key={c.name}>{c.name}</option>)}
          </select>
          <select className="field" aria-label="Time" value={view.maxMinutes} onChange={(e) => setView({ maxMinutes: Number(e.target.value) })}>
            {TIMES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          {sources.length > 0 && (
            <select className="field wide" aria-label="Source" value={source} onChange={(e) => setView({ source: e.target.value })}>
              <option value="">Any source</option>
              {sources.map((s) => <option key={s.name}>{s.name}</option>)}
            </select>
          )}
        </div>
        {cooking.length > 0 && (
          <div className="narrow cooking">
            {cooking.map((r) => (
              <Link key={r.id} href={`/recipes/${r.id}`}>
                <span>Cooking: {r.title}</span>
                <span className={r.up ? 'small timer' : 'small'}>{r.up ? 'Time’s up' : `${r.done} of ${r.stepCount} done`}</span>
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
          <div className="blank">No recipes yet. Paste a link above to add your first one, or write your own.</div>
        )}
        {all.length > 0 && !link && (
          <>
            <div className="row headings">{heading('title', 'Name')}{heading('category', 'Category')}{heading('minutes', 'Time')}</div>
            {rows.map((r) => (
              <Link key={r.id} className="row" href={`/recipes/${r.id}`} prefetch={false}>
                <span className="col-title">{r.title} {r.hit && <span className="small">{r.hit}</span>}</span>
                <span className="col-category">{r.category}</span>
                <span className="col-minutes">{duration(r.minutes)}</span>
              </Link>
            ))}
            {rows.length === 0 && (
              <div className="blank">
                No recipes match.{' '}
                <button className="action" onClick={() => setView({ ...EVERYTHING, sort: view.sort, direction: view.direction })}>Clear filters</button>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
