'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from '@/lib/client/api';
import { amountText, plainFractions, quantity, readQuantity, UNIT_NAMES } from '@/lib/amounts';
import { APP_NAME, hostOf, pictureUrl, webAddress } from '@/lib/format';
import { repairStarts, startOptions } from '@/lib/plan';
import type { Ingredient, Note, NoteKind, Recipe, Starts, Step } from '@/lib/types';
import { BackLink } from './BackLink';
import { useLibrary } from './Library';
import { useRecipe } from './useRecipe';

type Keyed<T> = T & { row: number };
/** A line of the ingredient list: an ingredient, or the heading of a section with its name. */
type IngredientDraft = { amount: string; unit: string; name: string; heading?: boolean };
type LineKind = 'step' | NoteKind;
/** A step or a note. A line keeps its step settings while it is a note, so changing it back loses nothing. */
type LineDraft = Omit<Step, 'minutes'> & { minutes: string; kind: LineKind };

const KINDS: [LineKind, string][] = [['step', 'Step'], ['tip', 'Tip'], ['ahead', 'Make ahead'], ['storage', 'Storage']];
type Draft = {
  title: string; category: string; serves: string; minutes: string; source: string; link: string; picture: string;
  ingredients: Keyed<IngredientDraft>[];
  /** Steps and notes in recipe order. */
  lines: LineDraft[];
};

let lastRow = 0;
const row = (i: IngredientDraft = { amount: '', unit: '', name: '' }): Keyed<IngredientDraft> => ({ ...i, row: (lastRow += 1) });
/** Null when the amount isn't one. "2 cups" typed into the amount alone still works. */
function ingredientOf({ amount, unit, name }: IngredientDraft): Ingredient | null {
  const typed = plainFractions(amount);
  const found = readQuantity(typed);
  const extra = found ? found.rest : typed.replace(/^an? /i, '');
  if (extra && unit.trim()) return null;
  return { ...quantity(found?.amount, found?.max), unit: unit || extra, name };
}

/** Each ingredient goes in the section whose heading is above it. Null for an amount that can't be read. */
function ingredientsIn(rows: IngredientDraft[]): (Ingredient | null)[] {
  let section = '';
  return rows.map((r) => {
    if (r.heading) section = r.name.trim() || section;
    const found = r.heading ? { amount: null, unit: '', name: '' } : ingredientOf(r);
    return found && section ? { ...found, section } : found;
  });
}

const rowsOf = (ingredients: Ingredient[]) =>
  ingredients.flatMap(({ unit, name, section, ...q }, n) => [
    ...(section && section !== ingredients[n - 1]?.section ? [row({ amount: '', unit: '', name: section, heading: true })] : []),
    row({ amount: amountText(q, unit), unit, name }),
  ]);

const emptyLine = (key: number, kind: LineKind = 'step'): LineDraft => ({ key, kind, text: '', minutes: '', handsOff: false, starts: 'after', picture: '' });
/** The list with one item swapped with the one above it. */
const movedUp = <T,>(list: T[], at: number): T[] => [...list.slice(0, at - 1), list[at], list[at - 1], ...list.slice(at + 1)];
const numeral = (n: number) => (n ? String(n) : '');
const nextKey = (lines: { key: number }[]) => Math.max(0, ...lines.map((l) => l.key)) + 1;
const stepsIn = (lines: LineDraft[]): Step[] =>
  lines.filter((l) => l.kind === 'step').map(({ kind, minutes, ...step }) => ({ ...step, minutes: Number(minutes) || 0 }));

/** Puts each note back where it stood among the steps. */
function linesOf({ steps, notes }: Recipe): LineDraft[] {
  let key = nextKey(steps);
  const notesAfter = (after: number | null) =>
    notes.filter((n) => n.after === after).map((n) => ({ ...emptyLine(key++, n.kind), text: n.text }));
  return [
    ...notesAfter(null),
    ...steps.flatMap((s) => [{ ...s, kind: 'step' as const, minutes: numeral(s.minutes) }, ...notesAfter(s.key)]),
  ];
}

function notesIn(lines: LineDraft[]): Note[] {
  let after: number | null = null;
  return lines.flatMap((l) => {
    if (l.kind !== 'step') return [{ kind: l.kind, text: l.text, after }];
    after = l.key;
    return [];
  });
}

const draftOf = (r: Recipe): Draft => ({
  ...r,
  serves: String(r.serves),
  minutes: numeral(r.minutes),
  ingredients: rowsOf(r.ingredients),
  lines: linesOf(r),
});

export function EditRecipe({ id }: { id: string }) {
  const { recipe, fresh, error } = useRecipe(id);
  if (recipe && fresh) return <Editor recipe={recipe} />;
  return (
    <main className="page full">
      <div className="bar"><BackLink /></div>
      {error && <div className="blank" role="alert">{error}</div>}
    </main>
  );
}

export function NewRecipe() {
  return <Editor link={useSearchParams().get('link') ?? ''} />;
}

function Editor({ recipe, link = '' }: { recipe?: Recipe; link?: string }) {
  const router = useRouter();
  const { recipes, view, save } = useLibrary();
  const [d, setDraft] = useState<Draft>(() =>
    recipe ? draftOf(recipe) : {
      title: '', category: view.categories.length === 1 ? view.categories[0] : '', serves: '4', minutes: '', link, picture: '',
      source: recipes?.find((r) => r.source && link && hostOf(r.link) === hostOf(link))?.source ?? hostOf(link),
      ingredients: [row(), row(), row()], lines: [emptyLine(1)],
    },
  );
  const [errors, setErrors] = useState<{ title?: string; link?: string; ingredients?: string; other?: string }>({});
  const [showOriginal, setShowOriginal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState(0);
  const dirty = useRef(false);

  useEffect(() => {
    document.title = `${recipe ? 'Edit' : 'New recipe'} · ${APP_NAME}`;
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [recipe]);

  const names = (pick: 'category' | 'source') => [...new Set((recipes ?? []).map((r) => r[pick]).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const categories = useMemo(() => names('category'), [recipes]);
  const sources = useMemo(() => names('source'), [recipes]);

  const change = (update: (draft: Draft) => Draft) => {
    dirty.current = true;
    setDraft(update);
  };
  const set = (part: Partial<Draft>) => change((draft) => ({ ...draft, ...part }));
  const setIngredient = (at: number, part: Partial<IngredientDraft>) =>
    change((draft) => ({ ...draft, ingredients: draft.ingredients.map((x) => (x.row === at ? { ...x, ...part } : x)) }));
  const setLine = (key: number, part: Partial<LineDraft>) =>
    change((draft) => ({ ...draft, lines: draft.lines.map((x) => (x.key === key ? { ...x, ...part } : x)) }));

  const addRow = (at: number, added: Keyed<IngredientDraft>) =>
    change((draft) => ({ ...draft, ingredients: [...draft.ingredients.slice(0, at), added, ...draft.ingredients.slice(at)] }));

  const upload = async (file: File | undefined, done: (picture: string) => void) => {
    if (!file) return;
    setUploads((n) => n + 1);
    setErrors((e) => ({ ...e, other: undefined }));
    try {
      done(await api.addPicture(file));
    } catch (error) {
      setErrors((e) => ({ ...e, other: (error as Error).message }));
    } finally {
      setUploads((n) => n - 1);
    }
  };

  const leave = () => {
    dirty.current = false;
    router.push(recipe ? `/recipes/${recipe.id}` : '/');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || uploads) return;
    const ingredients = ingredientsIn(d.ingredients);
    const unread = ingredients.indexOf(null);
    const problems = {
      title: d.title.trim() ? undefined : 'Give it a name first.',
      link: !d.link.trim() || webAddress(d.link) ? undefined : 'That doesn’t look like a web address.',
      ingredients: unread < 0 ? undefined : 'Write each amount as a number, like 2, 1 1/2 or 2-3.',
    };
    setErrors(problems);
    if (problems.title || problems.link || problems.ingredients) {
      document.getElementById(problems.title ? 'title' : problems.link ? 'link' : `amount-${d.ingredients[unread].row}`)?.focus();
      return;
    }
    setSaving(true);
    const lines = d.lines.filter((l) => l.text.trim() || (l.kind === 'step' && l.picture));
    const { lines: _, ...rest } = d;
    try {
      const saved = await save(
        {
          ...rest,
          serves: Number(d.serves) || 1,
          minutes: Number(d.minutes) || 0,
          ingredients: ingredients.filter((i): i is Ingredient => !!i?.name.trim()),
          steps: repairStarts(stepsIn(lines)),
          notes: notesIn(lines),
        },
        recipe?.id,
      );
      dirty.current = false;
      router.push(`/recipes/${saved.id}`);
    } catch (error) {
      setErrors({ other: (error as Error).message });
      setSaving(false);
    }
  };

  const steps = stepsIn(d.lines);

  return (
    <main className="page full">
      <form className="editor" onSubmit={submit} noValidate>
        <div className="bar">
          <button type="button" className="action" onClick={leave}>Cancel</button>
          {errors.other && <span role="alert" className="error">{errors.other}</span>}
          <button type="submit" className="primary" disabled={saving || uploads > 0}>
            {uploads ? 'Adding picture…' : saving ? 'Saving…' : 'Save'}
          </button>
        </div>

        <div className="group">
          <div className="fields">
            <div className="labelled name">
              <label htmlFor="title">Name</label>
              <input id="title" className="field strong" type="text" value={d.title} onChange={(e) => set({ title: e.target.value })} aria-describedby="title-error" />
              <span id="title-error" role="alert" className="error">{errors.title}</span>
            </div>
            <div className="labelled grow">
              <label htmlFor="category">Category</label>
              <input id="category" className="field" type="text" list="categories" placeholder="Pick one or type a new one" value={d.category} onChange={(e) => set({ category: e.target.value })} />
              <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div className="labelled">
              <label htmlFor="serves">Serves</label>
              <input id="serves" className="field" type="number" min="1" value={d.serves} onChange={(e) => set({ serves: e.target.value })} />
            </div>
            <div className="labelled">
              <label htmlFor="minutes">Total minutes</label>
              <input id="minutes" className="field" type="number" min="0" value={d.minutes} onChange={(e) => set({ minutes: e.target.value })} />
            </div>
          </div>
          <div className="fields">
            <div className="labelled grow">
              <label htmlFor="source">Source</label>
              <input id="source" className="field" type="text" list="sources" placeholder="A site, a cookbook, a person" value={d.source} onChange={(e) => set({ source: e.target.value })} />
              <datalist id="sources">{sources.map((s) => <option key={s} value={s} />)}</datalist>
            </div>
            <div className="labelled grow">
              <label htmlFor="link">Link (optional)</label>
              <input id="link" className="field" type="text" inputMode="url" autoCapitalize="none" placeholder="https://" value={d.link} onChange={(e) => set({ link: e.target.value })} aria-describedby="link-error" />
              <span id="link-error" role="alert" className="error">{errors.link}</span>
            </div>
            <div className="picture-row">
              {d.picture && <img src={pictureUrl(d.picture)} alt="Recipe picture" />}
              <PictureButton has={!!d.picture} onPick={(f) => upload(f, (picture) => set({ picture }))} />
              {d.picture && <button type="button" className="quiet" onClick={() => set({ picture: '' })}>Remove picture</button>}
            </div>
          </div>
        </div>

        <div className="columns">
          <section>
            <h2>Ingredients</h2>
            {d.ingredients.map((i, at) => (
              <Fragment key={i.row}>
                {i.heading && at > 0 && <button type="button" className="action" onClick={() => addRow(at, row())}>Add ingredient</button>}
                <div className={i.heading ? 'ingredient-row heading' : 'ingredient-row'}>
                  {i.heading ? (
                    <input className="field strong section-name" type="text" aria-label="Section" placeholder="Section, such as Crust" value={i.name} onChange={(e) => setIngredient(i.row, { name: e.target.value })} />
                  ) : (
                    <>
                      <input id={`amount-${i.row}`} className="field amount" type="text" aria-label="Amount" placeholder="Amount" value={i.amount} onChange={(e) => setIngredient(i.row, { amount: e.target.value })} />
                      <input className="field unit" type="text" aria-label="Unit" placeholder="Unit" list="units" autoCapitalize="none" value={i.unit} onChange={(e) => setIngredient(i.row, { unit: e.target.value })} />
                      <input className="field name-field" type="text" aria-label="Ingredient" placeholder="Ingredient" value={i.name} onChange={(e) => setIngredient(i.row, { name: e.target.value })} />
                    </>
                  )}
                  <button type="button" className="quiet" aria-label={i.heading ? 'Move section heading up' : 'Move ingredient up'} disabled={at === 0} onClick={() => change((x) => ({ ...x, ingredients: movedUp(x.ingredients, at) }))}>↑</button>
                  <button type="button" className="quiet" aria-label={i.heading ? 'Remove section heading' : 'Remove ingredient'} onClick={() => change((x) => ({ ...x, ingredients: x.ingredients.filter((y) => y.row !== i.row) }))}>×</button>
                </div>
              </Fragment>
            ))}
            <datalist id="units">{UNIT_NAMES.map((u) => <option key={u} value={u} />)}</datalist>
            <span role="alert" className="error">{errors.ingredients}</span>
            <div className="add-rows">
              <button type="button" className="action" onClick={() => addRow(d.ingredients.length, row())}>Add ingredient</button>
              <button type="button" className="action" onClick={() => addRow(d.ingredients.length, row({ amount: '', unit: '', name: '', heading: true }))}>Add section</button>
            </div>
          </section>
          <section>
            <div className="edit-head">
              <h2>Steps and notes</h2>
              {recipe?.original && (
                <button type="button" className="action" aria-expanded={showOriginal} onClick={() => setShowOriginal(!showOriginal)}>
                  {showOriginal ? 'Hide original wording' : 'Show original wording'}
                </button>
              )}
            </div>
            {showOriginal && <ol className="original">{recipe?.original?.map((text, n) => <li key={n}>{text}</li>)}</ol>}
            {d.lines.map((l, at) => {
              const isStep = l.kind === 'step';
              const i = steps.findIndex((s) => s.key === l.key);
              const options = isStep ? startOptions(steps, i) : [];
              const name = isStep ? `Step ${i + 1}` : KINDS.find(([kind]) => kind === l.kind)![1];
              return (
                <div key={l.key} className="step-row">
                  <span className="step-no">{isStep && i + 1}</span>
                  <div className="step-fields">
                    <textarea aria-label={name} rows={2} placeholder={isStep ? 'What happens in this step?' : 'What’s good to know?'} value={l.text} onChange={(e) => setLine(l.key, { text: e.target.value })} />
                    <div className="step-options">
                      <div className="kinds" role="group" aria-label="What this line is">
                        {KINDS.map(([kind, label]) => (
                          <button key={kind} type="button" aria-pressed={l.kind === kind} onClick={() => setLine(l.key, { kind })}>{label}</button>
                        ))}
                      </div>
                      {isStep && i > 0 && (
                        <select
                          className="field"
                          aria-label={`When step ${i + 1} starts`}
                          value={options.some((o) => o.value === l.starts) ? String(l.starts) : 'after'}
                          onChange={(e) => setLine(l.key, { starts: options.find((o) => String(o.value) === e.target.value)?.value ?? ('after' as Starts) })}
                        >
                          {options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
                        </select>
                      )}
                      {isStep && (
                        <>
                          <label><input className="field minutes" type="number" min="0" value={l.minutes} onChange={(e) => setLine(l.key, { minutes: e.target.value })} />min</label>
                          <label><input type="checkbox" checked={l.handsOff} onChange={(e) => setLine(l.key, { handsOff: e.target.checked })} />Hands-off</label>
                          <PictureButton has={!!l.picture} onPick={(f) => upload(f, (picture) => setLine(l.key, { picture }))} />
                          {l.picture && <button type="button" className="quiet" onClick={() => setLine(l.key, { picture: '' })}>Remove picture</button>}
                        </>
                      )}
                      {at > 0 && (
                        <button
                          type="button"
                          className="action"
                          onClick={() => change((x) => ({ ...x, lines: movedUp(x.lines, at) }))}
                        >
                          Move up
                        </button>
                      )}
                      <button type="button" className="quiet" onClick={() => change((x) => ({ ...x, lines: x.lines.filter((y) => y.key !== l.key) }))}>Remove</button>
                    </div>
                    {isStep && l.picture && <img src={pictureUrl(l.picture)} alt="" />}
                  </div>
                </div>
              );
            })}
            <button type="button" className="action" onClick={() => change((x) => ({ ...x, lines: [...x.lines, emptyLine(nextKey(x.lines))] }))}>Add a line</button>
            <div className="save-below">
              {errors.other && <span className="error">{errors.other}</span>}
              <button type="submit" className="primary" disabled={saving || uploads > 0}>{saving ? 'Saving…' : 'Save recipe'}</button>
            </div>
          </section>
        </div>
      </form>
    </main>
  );
}

function PictureButton({ has, onPick }: { has: boolean; onPick: (file: File | undefined) => void }) {
  return (
    <label className="action file">
      {has ? 'Change picture' : 'Add picture'}
      <input
        className="hidden"
        type="file"
        accept="image/*"
        onChange={(e) => {
          onPick(e.target.files?.[0]);
          e.target.value = ''; // So picking the same file again still counts.
        }}
      />
    </label>
  );
}
