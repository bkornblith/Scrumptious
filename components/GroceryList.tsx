'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParam } from '@/lib/client/navigate';
import { APP_NAME } from '@/lib/format';
import { AISLES, groceryLines } from '@/lib/groceries';
import { AddLabel } from './AddRecipe';
import { BackLink } from './BackLink';
import { Blank } from './Blank';
import { Brand } from './Brand';
import { useLibrary } from './Library';
import { SettingsLink } from './SettingsLink';
import { Tabs } from './Tabs';
import { useHold } from './useHold';
import { Working } from './Working';

export function GroceryList() {
  const { groceries: { items, change }, loadError, reload, settings, recipes } = useLibrary();
  const from = useParam('from');
  const recipe = recipes?.find((r) => r.id === from);
  const [own, setOwn] = useState('');
  const lines = useMemo(() => groceryLines(items ?? [], settings.measurements), [items, settings.measurements]);
  const titles = useMemo(() => new Map(recipes?.map((r) => [r.id, r.title])), [recipes]);
  const left = lines.filter((l) => !l.done).length;
  const { hold, emptying } = useHold({
    verb: 'remove',
    onOne: (key) => change({ remove: lines.find((l) => l.key === key)?.ids ?? [] }),
    onAll: () => change({ remove: lines.flatMap((l) => l.ids) }),
  });
  useEffect(() => {
    document.title = `Grocery list · ${APP_NAME}`;
  }, []);

  return (
    <>
      <main className="page full" {...hold}>
        <header className="top">
          <Brand />
          <Tabs at="groceries" />
          <form
            id="add-own"
            className="find"
            onSubmit={(e) => {
              e.preventDefault();
              const name = own.trim();
              if (!name) return document.getElementById('own')?.focus();
              change({ put: [{ id: crypto.randomUUID(), amount: null, unit: '', name, scale: 1, done: false }] });
              setOwn('');
            }}
          >
            <label htmlFor="own" className="hidden">Add something else</label>
            <input id="own" className="field" type="text" autoComplete="off" enterKeyHint="done" maxLength={200} placeholder="Add something else" value={own} onChange={(e) => setOwn(e.target.value)} />
          </form>
          <Working />
          <div className="add"><button form="add-own" className="primary"><AddLabel>Add grocery</AddLabel></button></div>
          <SettingsLink />
        </header>
        <h1 className="hidden">Grocery list</h1>
        {recipe && <BackLink href={`/recipes/${recipe.id}`} label={recipe.title} />}
        {!items && loadError && <div className="blank" role="alert">{loadError} <button className="action" onClick={reload}>Try again</button></div>}
        {items && lines.length === 0 && <Blank drawing="bag" title="Nothing to buy yet" hint="Open a recipe and tap what you need." />}
        {lines.length > 0 && (
          <div className="groceries">
            <div className="row headings">
              <span className="col-title">
                <span className="heading">Name</span>
                <span role="status">{left ? `${left} to buy` : 'You have everything'}</span>
                {left < lines.length && <button className="action" onClick={() => change({ remove: lines.filter((l) => l.done).flatMap((l) => l.ids) })}>Done shopping</button>}
              </span>
              <span className="grocery-amount">Amount</span>
              <span className="grocery-for">Recipe</span>
            </div>
            {AISLES.map((aisle) => {
              const here = lines.filter((l) => l.aisle === aisle);
              return here.length > 0 && (
                <section key={aisle} aria-label={aisle}>
                  <h2 className="row aisle">{aisle}</h2>
                  {here.map((l) => (
                    <button key={l.key} className="row grocery" data-hold={l.key} aria-pressed={l.done} onClick={() => change({ done: Object.fromEntries(l.ids.map((id) => [id, !l.done])) })}>
                      <span className="col-title">
                        <span className="box">
                          <svg aria-hidden="true" width="12" height="10" viewBox="0 0 10 8" fill="none" stroke="#fff" strokeWidth="1.8"><path d="M1 4l3 3 5-6" /></svg>
                        </span>
                        <span className="grocery-name">{l.name}</span>
                      </span>{' '}
                      <span className="grocery-amount">{l.amount}</span>{' '}
                      <span className="grocery-for">{l.recipes.flatMap((id) => titles.get(id) ?? []).join(', ')}</span>
                    </button>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </main>
      {emptying && <div className="toast" role="status">Keep holding to empty the whole list</div>}
    </>
  );
}
