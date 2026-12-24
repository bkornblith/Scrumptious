'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from '@/lib/client/api';
import { amountText, plainFractions, quantity, readQuantity, UNIT_NAMES } from '@/lib/amounts';
import { APP_NAME, hostOf, pictureUrl, webAddress } from '@/lib/format';
import { repairStarts, startOptions } from '@/lib/plan';
import type { Ingredient, Recipe, Starts, Step } from '@/lib/types';
import { BackLink } from './BackLink';
import { useLibrary } from './Library';
import { useRecipe } from './useRecipe';

type Keyed<T> = T & { row: number };
type IngredientDraft = { amount: string; unit: string; name: string };
type StepDraft = Omit<Step, 'minutes'> & { minutes: string };
type Draft = {
  title: string; category: string; serves: string; minutes: string; source: string; link: string; picture: string;
  ingredients: Keyed<IngredientDraft>[];
  steps: StepDraft[];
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
const emptyStep = (key: number): StepDraft => ({ key, text: '', minutes: '', handsOff: false, starts: 'after', picture: '' });
const numeral = (n: number) => (n ? String(n) : '');
const numbered = (steps: StepDraft[]): Step[] => steps.map((s) => ({ ...s, minutes: Number(s.minutes) || 0 }));

const draftOf = (r: Recipe): Draft => ({
  ...r,
  serves: String(r.serves),
  minutes: numeral(r.minutes),
  ingredients: r.ingredients.map(({ unit, name, ...q }) => row({ amount: amountText(q, unit), unit, name })),
  steps: r.steps.map((s) => ({ ...s, minutes: numeral(s.minutes) })),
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
      ingredients: [row(), row(), row()], steps: [emptyStep(1)],
    },
  );
  const [errors, setErrors] = useState<{ title?: string; link?: string; ingredients?: string; other?: string }>({});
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
  const setStep = (key: number, part: Partial<StepDraft>) =>
    change((draft) => ({ ...draft, steps: draft.steps.map((x) => (x.key === key ? { ...x, ...part } : x)) }));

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
    const ingredients = d.ingredients.map(ingredientOf);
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
    try {
      const saved = await save(
        {
          ...d,
          serves: Number(d.serves) || 1,
          minutes: Number(d.minutes) || 0,
          ingredients: ingredients.filter((i) => i !== null),
          steps: repairStarts(numbered(d.steps).filter((s) => s.text.trim() || s.picture)),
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

  const steps = numbered(d.steps);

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
            {d.ingredients.map((i) => (
              <div key={i.row} className="ingredient-row">
                <input id={`amount-${i.row}`} className="field amount" type="text" aria-label="Amount" placeholder="Amount" value={i.amount} onChange={(e) => setIngredient(i.row, { amount: e.target.value })} />
                <input className="field unit" type="text" aria-label="Unit" placeholder="Unit" list="units" autoCapitalize="none" value={i.unit} onChange={(e) => setIngredient(i.row, { unit: e.target.value })} />
                <input className="field name-field" type="text" aria-label="Ingredient" placeholder="Ingredient" value={i.name} onChange={(e) => setIngredient(i.row, { name: e.target.value })} />
                <button type="button" className="quiet" aria-label="Remove ingredient" onClick={() => change((x) => ({ ...x, ingredients: x.ingredients.filter((y) => y.row !== i.row) }))}>×</button>
              </div>
            ))}
            <datalist id="units">{UNIT_NAMES.map((u) => <option key={u} value={u} />)}</datalist>
            <span role="alert" className="error">{errors.ingredients}</span>
            <button type="button" className="action" onClick={() => change((x) => ({ ...x, ingredients: [...x.ingredients, row()] }))}>Add ingredient</button>
          </section>
          <section>
            <h2>Steps</h2>
            {d.steps.map((s, i) => {
              const options = startOptions(steps, i);
              return (
                <div key={s.key} className="step-row">
                  <span className="step-no">{i + 1}</span>
                  <div className="step-fields">
                    <textarea aria-label={`Step ${i + 1}`} rows={2} placeholder="What happens in this step?" value={s.text} onChange={(e) => setStep(s.key, { text: e.target.value })} />
                    <div className="step-options">
                      {i > 0 && (
                        <select
                          className="field"
                          aria-label={`When step ${i + 1} starts`}
                          value={options.some((o) => o.value === s.starts) ? String(s.starts) : 'after'}
                          onChange={(e) => setStep(s.key, { starts: options.find((o) => String(o.value) === e.target.value)?.value ?? ('after' as Starts) })}
                        >
                          {options.map((o) => <option key={o.value} value={String(o.value)}>{o.label}</option>)}
                        </select>
                      )}
                      <label><input className="field minutes" type="number" min="0" value={s.minutes} onChange={(e) => setStep(s.key, { minutes: e.target.value })} />min</label>
                      <label><input type="checkbox" checked={s.handsOff} onChange={(e) => setStep(s.key, { handsOff: e.target.checked })} />Hands-off</label>
                      <PictureButton has={!!s.picture} onPick={(f) => upload(f, (picture) => setStep(s.key, { picture }))} />
                      {s.picture && <button type="button" className="quiet" onClick={() => setStep(s.key, { picture: '' })}>Remove picture</button>}
                      {i > 0 && (
                        <button
                          type="button"
                          className="action"
                          onClick={() => change((x) => {
                            const list = [...x.steps];
                            [list[i - 1], list[i]] = [list[i], list[i - 1]];
                            return { ...x, steps: list };
                          })}
                        >
                          Move up
                        </button>
                      )}
                      <button type="button" className="quiet" onClick={() => change((x) => ({ ...x, steps: x.steps.filter((y) => y.key !== s.key) }))}>Remove</button>
                    </div>
                    {s.picture && <img src={pictureUrl(s.picture)} alt="" />}
                  </div>
                </div>
              );
            })}
            <button type="button" className="action" onClick={() => change((x) => ({ ...x, steps: [...x.steps, emptyStep(Math.max(0, ...x.steps.map((y) => y.key)) + 1)] }))}>Add step</button>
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
