'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type FormEvent } from 'react';
import { fade, keepInPlace, useGlide } from '@/lib/client/motion';
import { go, useParam } from '@/lib/client/navigate';
import { newPictureName, sendPicture } from '@/lib/client/pictures';
import { APP_NAME, duration, hostOf, webAddress } from '@/lib/format';
import { ingredientLine, readIngredient } from '@/lib/ingredient';
import { repairStarts, startOptions } from '@/lib/plan';
import type { Ingredient, Note, NoteKind, Recipe, Starts, Step } from '@/lib/types';
import { BackLink } from './BackLink';
import { ConfirmButton } from './ConfirmButton';
import { useLibrary } from './Library';
import { Picture } from './Picture';
import { useRecipe } from './useRecipe';
import { moved, useSort } from './useSort';
import { Working } from './Working';

type Keyed<T> = T & { row: number };
/** A line of the ingredient list: an ingredient as it is typed, or the heading of a section with its name. */
type IngredientDraft = { text: string; heading?: boolean; /** What it was before editing. */ was?: Ingredient };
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
const row = (i: IngredientDraft = { text: '' }): Keyed<IngredientDraft> => ({ ...i, row: (lastRow += 1) });

/** Each ingredient goes in the section whose heading is above it. A line nobody changed stays exactly what it was. */
function ingredientsIn(rows: IngredientDraft[]): Ingredient[] {
  let section = '';
  return rows.flatMap(({ text, heading, was }) => {
    if (heading) section = text.trim() || section;
    if (heading || !text.trim()) return [];
    const { section: _, ...found } = was && text === ingredientLine(was) ? was : readIngredient(text);
    return [section ? { ...found, section } : found];
  });
}

const rowsOf = (ingredients: Ingredient[]) =>
  ingredients.flatMap((i, n) => [
    ...(i.section && i.section !== ingredients[n - 1]?.section ? [row({ text: i.section, heading: true })] : []),
    row({ text: ingredientLine(i), was: i }),
  ]);

const emptyLine = (key: number, kind: LineKind = 'step'): LineDraft => ({ key, kind, text: '', minutes: '', handsOff: false, starts: 'after', picture: '' });
/** Once it is on the page. */
const focusOn = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());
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
  const { recipe, error } = useRecipe(id);
  if (recipe) return <Editor key={id} recipe={recipe} />;
  return (
    <main className="page full">
      <div className="bar"><BackLink /></div>
      {error && <div className="blank" role="alert">{error}</div>}
    </main>
  );
}

export function NewRecipe() {
  const link = useParam('link') ?? '';
  return <Editor key={link} link={link} />;
}

function Editor({ recipe, link = '' }: { recipe?: Recipe; link?: string }) {
  const { recipes, view, save, remove, dropPicture } = useLibrary();
  const [d, setDraft] = useState<Draft>(() =>
    recipe ? draftOf(recipe) : {
      title: '', category: view.categories.length === 1 ? view.categories[0] : '', serves: '4', minutes: '', link, picture: '',
      source: recipes?.find((r) => r.source && link && hostOf(r.link) === hostOf(link))?.source ?? hostOf(link),
      ingredients: [row()], lines: [emptyLine(1)],
    },
  );
  const [errors, setErrors] = useState<{ title?: string; link?: string; other?: string }>({});
  /** The step or note whose settings show. The rest are only their words. */
  const [opened, setOpened] = useState<number | null>(recipe ? null : 1);
  const [showOriginal, setShowOriginal] = useState(false);
  const dirty = useRef(false);
  /** Whether this page is still open, for what becomes of a picture that can't be saved. */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  useEffect(() => {
    document.title = `${recipe ? 'Edit' : 'New recipe'} · ${APP_NAME}`;
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [recipe]);

  // It opens with this device's copy. A newer one that arrives shows too, until something is changed here.
  const shown = useRef(recipe);
  useEffect(() => {
    if (!recipe || recipe === shown.current) return;
    if (!dirty.current && JSON.stringify({ ...recipe, version: '' }) !== JSON.stringify({ ...shown.current, version: '' })) setDraft(draftOf(recipe));
    shown.current = recipe;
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

  const addRow = (at: number, added: Keyed<IngredientDraft>) => {
    change((draft) => ({ ...draft, ingredients: [...draft.ingredients.slice(0, at), added, ...draft.ingredients.slice(at)] }));
    focusOn(`ingredient-${added.row}`);
  };
  const openLine = (key: number) => {
    // The one that was open closes, which may be above this one.
    keepInPlace(document.getElementById(`row-${key}`), () => setOpened(key));
    focusOn(`line-${key}`);
  };
  const addLine = () => {
    const line = emptyLine(nextKey(d.lines));
    change((x) => ({ ...x, lines: [...x.lines, line] }));
    openLine(line.key);
  };
  const ingredientOrder = useSort((from, to) => change((x) => ({ ...x, ingredients: moved(x.ingredients, from, to) })));
  const lineOrder = useSort((from, to) => change((x) => ({ ...x, lines: moved(x.lines, from, to) })));
  useGlide(ingredientOrder.list, ':scope > *', d.ingredients.map((i) => i.row).join());
  useGlide(lineOrder.list, ':scope > *', d.lines.map((l) => l.key).join());

  /** Shows a picture at once and sends it meanwhile, so saving never waits for it. */
  const upload = async (file: File | undefined, before: string, line?: number) => {
    if (!file) return;
    const picture = newPictureName();
    if (line === undefined) set({ picture });
    else setLine(line, { picture });
    setErrors((e) => ({ ...e, other: undefined }));
    try {
      await sendPicture(file, picture);
    } catch (error) {
      const { message } = error as Error;
      if (!here.current) return dropPicture(picture, message);
      const back = <T extends { picture: string }>(x: T): T => (x.picture === picture ? { ...x, picture: before } : x);
      change((draft) => ({ ...back(draft), lines: draft.lines.map(back) }));
      setErrors((e) => ({ ...e, other: message }));
    }
  };

  const leave = () => {
    dirty.current = false;
    go(recipe ? `/recipes/${recipe.id}` : '/', { back: true });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problems = {
      title: d.title.trim() ? undefined : 'Give it a name first.',
      link: !d.link.trim() || webAddress(d.link) ? undefined : 'That doesn’t look like a web address.',
    };
    setErrors(problems);
    if (problems.title || problems.link) {
      document.getElementById(problems.title ? 'title' : 'link')?.focus();
      return;
    }
    const lines = d.lines.filter((l) => l.text.trim() || (l.kind === 'step' && l.picture));
    const { lines: _, ...rest } = d;
    try {
      const saved = save(
        {
          ...rest,
          serves: Number(d.serves) || 1,
          minutes: Number(d.minutes) || 0,
          ingredients: ingredientsIn(d.ingredients),
          steps: repairStarts(stepsIn(lines)),
          notes: notesIn(lines),
        },
        recipe?.id,
      );
      dirty.current = false;
      go(`/recipes/${saved.id}`);
    } catch (error) {
      setErrors({ other: (error as Error).message });
    }
  };

  const steps = stepsIn(d.lines);

  return (
    <main className="page full">
      <form className="editor" onSubmit={submit} noValidate>
        <div className="bar">
          <button type="button" className="action" onClick={leave}>Cancel</button>
          {errors.other && <span role="alert" className="error">{errors.other}</span>}
          <Working />
          <button type="submit" className="primary">Save</button>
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
              {d.picture && <Picture name={d.picture} alt="Recipe picture" />}
              <PictureButton has={!!d.picture} onPick={(f) => upload(f, d.picture)} />
              {d.picture && <button type="button" className="quiet" aria-label="Remove picture" onClick={() => set({ picture: '' })}>Remove</button>}
            </div>
          </div>
        </div>

        <div className="columns">
          <section>
            <h2>Ingredients</h2>
            <div className="sorted" ref={ingredientOrder.list}>
              {d.ingredients.map((i, at) => (
                <Fragment key={i.row}>
                  {i.heading && at > 0 && <button type="button" className="action" onClick={() => addRow(at, row())}>Add ingredient</button>}
                  <div className={i.heading ? 'ingredient-row heading' : 'ingredient-row'} {...ingredientOrder.row(at)}>
                    <input
                      id={`ingredient-${i.row}`}
                      className={i.heading ? 'field strong' : 'field'}
                      type="text"
                      aria-label={i.heading ? 'Section' : 'Ingredient'}
                      placeholder={i.heading ? 'Section, such as Crust' : '1½ cups flour'}
                      enterKeyHint="next"
                      value={i.text}
                      onChange={(e) => setIngredient(i.row, { text: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                        e.preventDefault(); // Goes on to the next ingredient, and doesn't save yet.
                        addRow(at + 1, row());
                      }}
                    />
                    <Handle label={i.heading ? 'Move section heading' : 'Move ingredient'} {...ingredientOrder.handle(at)} />
                    <RemoveButton label={i.heading ? 'Remove section heading' : 'Remove ingredient'} onClick={() => change((x) => ({ ...x, ingredients: x.ingredients.filter((y) => y.row !== i.row) }))} />
                  </div>
                </Fragment>
              ))}
            </div>
            <div className="add-rows">
              <button type="button" className="action" onClick={() => addRow(d.ingredients.length, row())}>Add ingredient</button>
              <button type="button" className="action" onClick={() => addRow(d.ingredients.length, row({ text: '', heading: true }))}>Add section</button>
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
            <div className="sorted" ref={lineOrder.list}>
              {d.lines.map((l, at) => {
                const isStep = l.kind === 'step';
                const i = steps.findIndex((s) => s.key === l.key);
                const options = isStep ? startOptions(steps, i) : [];
                const starts = options.find((o) => o.value === l.starts);
                const kind = KINDS.find(([k]) => k === l.kind)![1];
                const name = isStep ? `Step ${i + 1}` : kind;
                const about = isStep
                  ? [i > 0 && starts && starts.value !== 'after' && starts.label, duration(Number(l.minutes)), l.handsOff && 'hands-off', l.picture && 'picture']
                  : [kind];
                return (
                  <div key={l.key} id={`row-${l.key}`} className="step-row" {...lineOrder.row(at)}>
                    <span className="step-no">{isStep && i + 1}</span>
                    {opened !== l.key ? (
                      <button type="button" className="step-closed" aria-label={`Edit ${name.toLowerCase()}: ${l.text}`} onClick={() => openLine(l.key)}>
                        <span className={l.text ? undefined : 'muted'}>{l.text || 'Nothing here yet'}</span>
                        <span className="small">{about.filter(Boolean).join(' · ')}</span>
                      </button>
                    ) : (
                      <div className="step-fields">
                        <textarea id={`line-${l.key}`} aria-label={name} rows={2} placeholder={isStep ? 'What happens in this step?' : 'What’s good to know?'} value={l.text} onChange={(e) => setLine(l.key, { text: e.target.value })} />
                        <div className="step-options">
                          <div className="kinds" role="group" aria-label="What this line is">
                            {KINDS.map(([k, label]) => (
                              <button key={k} type="button" aria-pressed={l.kind === k} onClick={() => setLine(l.key, { kind: k })}>{label}</button>
                            ))}
                          </div>
                          {isStep && i > 0 && (
                            <select
                              className="field"
                              aria-label={`When step ${i + 1} starts`}
                              value={starts ? String(l.starts) : 'after'}
                              onChange={(e) => setLine(l.key, { starts: options.find((o) => String(o.value) === e.target.value)?.value ?? ('after' as Starts) })}
                            >
                              {options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
                            </select>
                          )}
                          {isStep && (
                            <>
                              <label><input className="field minutes" type="number" min="0" value={l.minutes} onChange={(e) => setLine(l.key, { minutes: e.target.value })} />min</label>
                              <label><input type="checkbox" checked={l.handsOff} onChange={(e) => setLine(l.key, { handsOff: e.target.checked })} />Hands-off</label>
                              <PictureButton has={!!l.picture} onPick={(f) => upload(f, l.picture, l.key)} />
                              {l.picture && <button type="button" className="quiet" aria-label="Remove picture" onClick={() => setLine(l.key, { picture: '' })}>Remove</button>}
                            </>
                          )}
                        </div>
                        {isStep && l.picture && <Picture name={l.picture} alt="" />}
                      </div>
                    )}
                    <Handle label={`Move ${name.toLowerCase()}`} {...lineOrder.handle(at)} />
                    <RemoveButton label={`Remove ${name.toLowerCase()}`} onClick={() => change((x) => ({ ...x, lines: x.lines.filter((y) => y.key !== l.key) }))} />
                  </div>
                );
              })}
            </div>
            <button type="button" className="action" onClick={addLine}>Add step or note</button>
          </section>
        </div>
        {recipe && (
          <div className="delete-recipe">
            <ConfirmButton
              className="danger"
              label="Delete recipe"
              question="Delete this recipe?"
              confirm="Delete"
              onConfirm={() => {
                dirty.current = false;
                fade(() => {
                  go('/', { back: true });
                  remove(recipe.id);
                });
              }}
            />
          </div>
        )}
      </form>
    </main>
  );
}

/** Drags a line to another place. The arrow keys move it too. */
function Handle({ label, ...props }: { label: string } & Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'onPointerDown' | 'onKeyDown'>) {
  return (
    <button type="button" className="handle" aria-label={`${label}: drag, or use the arrow keys`} {...props}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
        {[3, 8, 13].flatMap((y) => [5.5, 10.5].map((x) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.4" />))}
      </svg>
    </button>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="remove" aria-label={label} onClick={onClick}>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
    </button>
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
