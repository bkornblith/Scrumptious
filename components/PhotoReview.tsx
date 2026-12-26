'use client';

import { useEffect, useState } from 'react';
import { go, staying } from '@/lib/client/navigate';
import { APP_NAME, count } from '@/lib/format';
import { isOpen, settle, type Found, type PhotoRecipe } from '@/lib/photos';
import { BackLink } from './BackLink';
import { ConfirmButton } from './ConfirmButton';
import { useLibrary } from './Library';

const listed = (places: number[]) => `${places.length === 1 ? 'Photo' : 'Photos'} ${places.map((p) => p + 1).join(' and ')}`;
const filled = (lines: string[]) => lines.filter((line) => line.trim());

/** The recipes read in photos, to approve before they are saved. */
export function PhotoReview() {
  const { photos: all, say } = useLibrary();
  const { photos, found, reading, saving, error, save, clear, retry } = all;
  const [opened, setOpened] = useState<number | null>(null);
  useEffect(() => {
    document.title = `Recipes from photos · ${APP_NAME}`;
  }, []);
  // Photos aren't kept, so there is nothing here after a reload.
  useEffect(() => {
    if (!photos.length) go('/', { replace: true });
  }, [photos.length]);

  const kept = found.filter((f) => f.keep);
  const open = kept.filter((f) => isOpen(f.recipe)).length;
  const problems = photos.flatMap((p, place) => (p.state === 'failed' || p.state === 'empty' ? [{ ...p, place }] : []));

  const submit = async () => {
    const stayed = staying();
    const saved = await save();
    if (saved.length < kept.length) {
      if (!stayed()) say('Couldn’t save all of the recipes from your photos', { href: '/photos', label: 'See why' });
      return;
    }
    const href = saved.length === 1 ? `/recipes/${saved[0].id}` : '/';
    if (stayed()) go(href);
    say(`Saved ${count(saved.length, 'recipe')}`, stayed() || href === '/' ? undefined : { href, label: 'Open' });
  };

  return (
    <main className="page">
      <div className="bar"><BackLink /></div>
      <h1 className="review-title">{found.length ? `${count(found.length, 'recipe')} in your ${count(photos.length, 'photo')}` : reading ? 'Reading your photos' : 'No recipes found'}</h1>
      {problems.map((p) => (
        <div key={p.url} className="panel review-problem">
          <span className="thumbs"><img src={p.url} alt={`Photo ${p.place + 1}`} /></span>
          <span>{p.state === 'empty' ? `There is no recipe in photo ${p.place + 1}.` : `Photo ${p.place + 1}: ${p.problem}`}</span>
          <button className="action" disabled={reading} onClick={() => retry(p.place)}>Try again</button>
        </div>
      ))}
      {reading && <div className="small" role="status">Reading {count(photos.filter((p) => p.state === 'reading').length, 'more photo')}</div>}
      {found.map((f, n) => (
        <Row key={f.key} found={f} above={found[n - 1]} opened={opened === f.key} onOpen={(now) => setOpened(now ? f.key : null)} />
      ))}
      <div className="review-foot">
        {error ? <span role="alert" className="error">{error}</span> : open > 0 && <span className="small" role="status">{open === 1 ? 'One recipe has a question' : `${open} recipes have a question`}</span>}
        {!saving && <ConfirmButton className="danger" label="Discard" question="Discard these recipes?" confirm="Discard" onConfirm={() => { clear(); go('/'); }} />}
        {found.length > 0 && <button className="primary" disabled={saving || reading || !kept.length || open > 0} onClick={submit}>{saving ? 'Saving…' : `Save ${count(kept.length, 'recipe')}`}</button>}
      </div>
    </main>
  );
}

function Row({ found, above, opened, onOpen }: { found: Found; above?: Found; opened: boolean; onOpen: (open: boolean) => void }) {
  const { photos: { photos, keep, change, joinAbove, split } } = useLibrary();
  const { key, recipe } = found;
  const [editing, setEditing] = useState(false);
  // Only a recipe the photo gives no name can be named here. It stays that way while the name is typed.
  const [unnamed] = useState(!recipe.title);
  const [ingredients, steps] = [filled(recipe.ingredients), filled(recipe.steps)];
  const name = recipe.title || 'A recipe without a name';
  return (
    <section className="panel review" aria-label={name}>
      <div className="review-line">
        <label className="review-keep"><input type="checkbox" checked={found.keep} aria-label={`Save ${name}`} onChange={(e) => keep(key, e.target.checked)} /></label>
        <span className="thumbs">{found.photos.map((p) => <img key={p} src={photos[p]?.url} alt="" />)}</span>
        <div className="review-name">
          <strong>{name}</strong>
          <span className="small">{listed(found.photos)} · {count(ingredients.length, 'ingredient')}, {count(steps.length, 'step')}</span>
        </div>
        <button className="action" aria-expanded={opened} onClick={() => onOpen(!opened)}>{opened ? 'Close' : 'View'}</button>
      </div>
      {found.keep && unnamed && (
        <div className="ask labelled">
          <label htmlFor={`name-${key}`}>The photo shows no name. What is it called?</label>
          <input id={`name-${key}`} className="field" type="text" value={recipe.title} onChange={(e) => change(key, { ...recipe, title: e.target.value })} />
        </div>
      )}
      {found.keep && recipe.doubts.map((d) => (
        <div key={`${d.list}-${d.at}`} className="ask" role="group" aria-label={d.about}>
          <div><strong>{d.about}</strong>{d.ask === 'which' ? ': which does the photo say?' : ': is this in the photo?'}</div>
          <div className="ask-options">
            <div className="kinds">{d.options.map((o) => <button key={o.label} onClick={() => change(key, settle(recipe, d, o.line))}>{o.label}</button>)}</div>
            {!opened && <button className="action" onClick={() => onOpen(true)}>See photo</button>}
          </div>
        </div>
      ))}
      {!recipe.checked && <p className="small review-note">This one was hard to read, so compare it with the photo before you save it.</p>}
      {opened && (
        <div className="review-open">
          <div className="review-photos">{found.photos.map((p) => <a key={p} href={photos[p]?.url} target="_blank" rel="noreferrer"><img src={photos[p]?.url} alt={`Photo ${p + 1}`} /></a>)}</div>
          {editing ? <Edit recipe={recipe} onChange={(next) => change(key, next)} onDone={() => setEditing(false)} /> : (
            <div>
              <div className="review-text">
                <div>
                  <h2>Ingredients</h2>
                  <ul>{ingredients.map((line, i) => <li key={i}>{line.endsWith(':') ? <strong>{line.slice(0, -1)}</strong> : line}</li>)}</ul>
                </div>
                <div>
                  <h2>Steps</h2>
                  <ol>{steps.map((line, i) => <li key={i}>{line}</li>)}</ol>
                  {recipe.notes.length > 0 && <><h2>Notes</h2><ul>{recipe.notes.map((line, i) => <li key={i}>{line}</li>)}</ul></>}
                </div>
              </div>
              <div className="review-actions">
                {recipe.doubts.length === 0 && <button className="action" onClick={() => setEditing(true)}>Edit</button>}
                {found.pieces
                  ? <button className="action" onClick={() => split(key)}>Split into two recipes</button>
                  : above && !above.photos.some((p) => found.photos.includes(p)) && <button className="action" onClick={() => joinAbove(key)}>Join with the recipe above</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const LISTS = [['ingredients', 'Ingredients'], ['steps', 'Steps'], ['notes', 'Notes']] as const;

/** The text as it was read, with each ingredient and step on a line of its own. Changes count as they are typed, so saving never misses one. */
function Edit({ recipe, onChange, onDone }: { recipe: PhotoRecipe; onChange: (recipe: PhotoRecipe) => void; onDone: () => void }) {
  const [title, setTitle] = useState(recipe.title);
  const [text, setText] = useState(() => ({ ingredients: filled(recipe.ingredients).join('\n'), steps: filled(recipe.steps).join('\n'), notes: filled(recipe.notes).join('\n') }));
  const lines = (value: string) => filled(value.split('\n').map((line) => line.trim()));
  return (
    <form className="review-edit" onSubmit={(e) => { e.preventDefault(); onDone(); }}>
      <div className="labelled">
        <label htmlFor="photo-title">Name</label>
        <input id="photo-title" className="field" type="text" required value={title} onChange={(e) => { setTitle(e.target.value); onChange({ ...recipe, title: e.target.value.trim() || recipe.title }); }} />
      </div>
      {LISTS.map(([list, label]) => (
        <div key={list} className="labelled">
          <label htmlFor={`photo-${list}`}>{label}, one on each line</label>
          <textarea id={`photo-${list}`} className="field" value={text[list]} onChange={(e) => { setText({ ...text, [list]: e.target.value }); onChange({ ...recipe, [list]: lines(e.target.value) }); }} />
        </div>
      ))}
      <div className="review-actions">
        <button className="action">Done</button>
      </div>
    </form>
  );
}
