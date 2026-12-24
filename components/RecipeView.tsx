'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { forServings, ingredientsByStep } from '@/lib/amounts';
import { hasTimerUp, minutesLeft, toggleStep, type Cook } from '@/lib/client/cooking';
import { APP_NAME, duration, hostOf, pictureUrl } from '@/lib/format';
import { plan, requirements, type Placed } from '@/lib/plan';
import type { Ingredient, Note, NoteKind, Recipe } from '@/lib/types';
import { BackLink } from './BackLink';
import { ConfirmButton } from './ConfirmButton';
import { useLibrary } from './Library';
import { useRecipe } from './useRecipe';

export function RecipeView({ id }: { id: string }) {
  const { recipe, error } = useRecipe(id);
  if (recipe) return <Loaded key={id} recipe={recipe} />;
  return (
    <main className="page">
      <div className="bar"><BackLink /></div>
      {error && <div className="blank" role="alert">{error}</div>}
    </main>
  );
}

function Loaded({ recipe }: { recipe: Recipe }) {
  const { recipes, cooks, setCook, now, remove, settings } = useLibrary();
  const [chosenServes, setServes] = useState(0);
  const serves = chosenServes || recipe.serves;
  const cook = cooks[recipe.id] as Cook | undefined;
  const blocks = useMemo(() => plan(recipe.steps), [recipe]);
  const needs = useMemo(() => requirements(blocks), [blocks]);
  const ingredients = useMemo(
    () => recipe.ingredients.map((i) => forServings(i, serves / recipe.serves, settings.measurements)),
    [recipe, serves, settings],
  );

  useEffect(() => {
    document.title = `${recipe.title} · ${APP_NAME}`;
  }, [recipe.title]);

  const uses = useMemo(
    () => ingredientsByStep(recipe.steps.map((s) => s.text), ingredients, serves !== recipe.serves),
    [recipe, ingredients, serves],
  );
  const { ahead, tips, storage, tipsOf } = useMemo(() => {
    const of = (kind: NoteKind) => recipe.notes.filter((n) => n.kind === kind);
    return {
      ahead: of('ahead'),
      storage: of('storage'),
      tips: of('tip').filter((n) => n.after === null),
      tipsOf: (key: number) => of('tip').filter((n) => n.after === key),
    };
  }, [recipe]);

  const doneCount = cook ? recipe.steps.filter((s) => cook.done[s.key]).length : 0;
  const allDone = doneCount === recipe.steps.length;
  const timers = cook ? recipe.steps.flatMap((s, i) => (cook.timers[s.key] ? [{ no: i + 1, end: cook.timers[s.key] }] : [])) : [];
  const elsewhere = recipes?.find((r) => r.id !== recipe.id && cooks[r.id] && hasTimerUp(cooks[r.id], now));

  const stop = () => setCook(recipe.id, null);

  return (
    <main className="page full">
      <div className="bar">
        <BackLink />
        <div className="bar-actions">
          {!cook && <ConfirmButton className="danger" label="Delete" question="Delete this recipe?" confirm="Delete" onConfirm={() => remove(recipe)} />}
          <Link className="action" href={`/recipes/${recipe.id}/edit`}>Edit</Link>
          {!cook && recipe.steps.length > 0 && (
            <button className="primary" onClick={() => setCook(recipe.id, { done: {}, timers: {}, total: recipe.steps.length })}>Start cooking</button>
          )}
        </div>
      </div>
      {elsewhere && <Link className="elsewhere timer" href={`/recipes/${elsewhere.id}`}>{elsewhere.title}: time’s up</Link>}

      <header className="recipe-head">
        <h1>{recipe.title}</h1>
        <dl className="facts">
          <div><dt>Category</dt><dd>{recipe.category}</dd></div>
          <div><dt>Time</dt><dd>{duration(recipe.minutes) || 'Not set'}</dd></div>
          <div>
            <dt>Source</dt>
            <dd>
              {recipe.link
                ? <a href={recipe.link} target="_blank" rel="noreferrer">{recipe.source || hostOf(recipe.link)}</a>
                : recipe.source || 'Not set'}
            </dd>
          </div>
        </dl>
      </header>

      <div className="columns">
        <section className="ingredients" aria-label="Ingredients">
          {recipe.picture && <img className="main-picture" src={pictureUrl(recipe.picture)} alt={recipe.title} />}
          <div className="ingredients-bar">
            <div className="serves">
              <button aria-label="Fewer servings" onClick={() => setServes(Math.max(1, serves - 1))}>−</button>
              <span aria-live="polite">Serves {serves}</span>
              <button aria-label="More servings" onClick={() => setServes(serves + 1)}>+</button>
            </div>
          </div>
          {ingredients.map((i, n) => (
            <div key={n} className="ingredient"><span>{i.amount}</span><span>{i.name}</span></div>
          ))}
        </section>

        <section className="steps" aria-label="Steps">
          <NoteGroup label="Make ahead" notes={ahead} place="before" />
          {blocks.map((block) => (
            <div key={block[0][0].step.key} className={block.length > 1 ? 'block together' : 'block'}>
              {block.length > 1 && <div className="small together-label">At the same time</div>}
              <div className="lanes">
                {block.map((lane) => (
                  <div key={lane[0].step.key} className="lane">
                    {lane.map((placed) =>
                      cook ? (
                        <CookStep
                          key={placed.step.key}
                          placed={placed}
                          tips={tipsOf(placed.step.key)}
                          needs={needs.get(placed.step.key) ?? []}
                          uses={uses[placed.index]}
                          cook={cook}
                          now={now}
                          onChange={(change) => setCook(recipe.id, change)}
                        />
                      ) : (
                        <ReadStep key={placed.step.key} placed={placed} tips={tipsOf(placed.step.key)} />
                      ),
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          {recipe.steps.length === 0 && <div className="muted">No steps yet.</div>}
          <NoteGroup label="Tips" notes={tips} place="after" />
          <NoteGroup label="Storage" notes={storage} place="after" />
        </section>
      </div>

      {cook && (
        <div className="cook-bar">
          <div className="cook-status">
            <span role="status">{allDone ? 'All steps done' : `${doneCount} of ${recipe.steps.length} done`}</span>
            {timers.map((t) => (
              <span key={t.no} className="timer">Step {t.no}: {t.end <= now ? 'time’s up' : `${minutesLeft(t.end, now)} min`}</span>
            ))}
          </div>
          {!allDone && (doneCount > 0 || timers.length > 0)
            ? <ConfirmButton className="action" label="Stop cooking" question="Lose your progress?" confirm="Stop" onConfirm={stop} />
            : <button className={allDone ? 'primary' : 'action'} onClick={stop}>{allDone ? 'Finish' : 'Stop cooking'}</button>}
        </div>
      )}
    </main>
  );
}

const lengthOf = ({ step }: Placed) => (step.minutes ? duration(step.minutes) + (step.handsOff ? ', hands-off' : '') : '');

function StepPicture({ placed: { step, index } }: { placed: Placed }) {
  return step.picture ? <img className="step-picture" src={pictureUrl(step.picture)} alt={`Step ${index + 1}`} loading="lazy" /> : null;
}

function NoteGroup({ label, notes, place }: { label: string; notes: Note[]; place: 'before' | 'after' }) {
  if (notes.length === 0) return null;
  return (
    <div className={`notes ${place}`}>
      <div className="note-label">{label}</div>
      {notes.map((n, i) => <p key={i}>{n.text}</p>)}
    </div>
  );
}

function Tips({ tips }: { tips: Note[] }) {
  return tips.map((t, i) => <div key={i} className="tip"><span className="note-label">Tip</span> {t.text}</div>);
}

function ReadStep({ placed, tips }: { placed: Placed; tips: Note[] }) {
  const length = lengthOf(placed);
  return (
    <div className="step">
      <div className="step-body">
        <div className="step-line"><span className="step-no">{placed.index + 1}</span><span className="step-text">{placed.step.text}</span></div>
        {length && <div className="step-note">{length}</div>}
        <Tips tips={tips} />
      </div>
      <StepPicture placed={placed} />
    </div>
  );
}

type CookStepProps = {
  placed: Placed;
  tips: Note[];
  needs: Placed[];
  uses: ReturnType<typeof forServings>[];
  cook: Cook;
  now: number;
  onChange: (change: (cook: Cook) => Cook) => void;
};

/** A step keeps its height in every state, so ticking one never moves the others. */
function CookStep({ placed, tips, needs, uses, cook, now, onChange }: CookStepProps) {
  const { step, index } = placed;
  const done = !!cook.done[step.key];
  const end = cook.timers[step.key] as number | undefined;
  const ready = needs.every((p) => cook.done[p.step.key]);
  const up = end !== undefined && end <= now;
  const state = done ? 'done' : up ? 'up' : end !== undefined ? 'running' : ready ? 'ready' : 'waiting';
  const amounts = uses.map((i) => `${i.amount} ${i.name.split(',')[0]}`.trim()).join(', ');
  const timed = step.handsOff && step.minutes > 0;

  const note = state === 'up' ? 'Time’s up, check it' : state === 'running' ? `${minutesLeft(end ?? 0, now)} min left` : lengthOf(placed);

  return (
    <div className={`step cook ${state}`}>
      <div className="step-body">
        <button className="step-line" aria-pressed={done} onClick={() => onChange((c) => toggleStep(c, step.key))}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none">
            <circle cx="11" cy="11" r="9.5" strokeWidth="1.75" />
            {done
              ? <path d="M6.8 11.4l2.8 2.8 5.6-6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              : <text x="11" y="15" textAnchor="middle" fontSize="11.5" fontWeight="600">{index + 1}</text>}
          </svg>
          <span className="step-text">{step.text}</span>
        </button>
        {amounts && <div className="step-note">{amounts}</div>}
        {step.minutes > 0 && (
          <div className={`step-note step-status${timed ? ' timed' : ''}${end !== undefined && !done ? ' timer' : ''}`}>
            {timed && state === 'ready' ? (
              <button
                className="action"
                onClick={() => onChange((c) => ({ ...c, timers: { ...c.timers, [step.key]: Date.now() + step.minutes * 60_000 } }))}
              >
                Start {duration(step.minutes)} timer
              </button>
            ) : (
              note
            )}
          </div>
        )}
        <Tips tips={tips} />
      </div>
      <StepPicture placed={placed} />
    </div>
  );
}
