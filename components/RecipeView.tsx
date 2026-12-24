'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { amountFor, ingredientsIn, type UnitMode } from '@/lib/amounts';
import { hasTimerUp, minutesLeft, toggleStep, type Cook } from '@/lib/client/cooking';
import { APP_NAME, duration, hostOf, pictureUrl } from '@/lib/format';
import { plan, requirements, type Placed } from '@/lib/plan';
import type { Ingredient, Recipe } from '@/lib/types';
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
  const { recipes, cooks, setCook, now, remove } = useLibrary();
  const [chosenServes, setServes] = useState(0);
  const [units, setUnits] = useState<UnitMode>('written');
  const serves = chosenServes || recipe.serves;
  const cook = cooks[recipe.id] as Cook | undefined;
  const blocks = useMemo(() => plan(recipe.steps), [recipe]);
  const needs = useMemo(() => requirements(blocks), [blocks]);
  const ingredients = useMemo(
    () => recipe.ingredients.map((i) => ({ name: i.name, amount: amountFor(i, serves / recipe.serves, units) })),
    [recipe, serves, units],
  );

  useEffect(() => {
    document.title = `${recipe.title} · ${APP_NAME}`;
  }, [recipe.title]);

  const doneCount = cook ? recipe.steps.filter((s) => cook.done[s.key]).length : 0;
  const allDone = doneCount === recipe.steps.length;
  const timers = cook ? recipe.steps.flatMap((s, i) => (cook.timers[s.key] ? [{ no: i + 1, end: cook.timers[s.key] }] : [])) : [];
  const elsewhere = recipes?.find((r) => r.id !== recipe.id && cooks[r.id] && hasTimerUp(cooks[r.id], now));

  const stop = () => setCook(recipe.id, null);

  return (
    <main className="page recipe">
      <div className="bar">
        <BackLink />
        <div className="bar-actions">
          {!cook && <ConfirmButton className="danger" label="Delete" question="Delete this recipe?" confirm="Delete" onConfirm={() => remove(recipe)} />}
          <Link className="action" href={`/recipes/${recipe.id}/edit`}>Edit</Link>
          {!cook && recipe.steps.length > 0 && (
            <button className="primary" onClick={() => setCook(recipe.id, { done: {}, timers: {} })}>Start cooking</button>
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
            <select aria-label="Units" value={units} onChange={(e) => setUnits(e.target.value as UnitMode)}>
              <option value="written">As written</option>
              <option value="cups">Cups</option>
              <option value="grams">Grams</option>
            </select>
          </div>
          {ingredients.map((i, n) => (
            <div key={n} className="ingredient"><span>{i.amount}</span><span>{i.name}</span></div>
          ))}
        </section>

        <section className="steps" aria-label="Steps">
          <div className="flow">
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
                            needs={needs.get(placed.step.key) ?? []}
                            ingredients={ingredients}
                            cook={cook}
                            now={now}
                            onChange={(change) => setCook(recipe.id, change)}
                          />
                        ) : (
                          <ReadStep key={placed.step.key} placed={placed} />
                        ),
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {recipe.steps.length === 0 && <div className="muted">No steps yet.</div>}
          </div>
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

function ReadStep({ placed }: { placed: Placed }) {
  const length = lengthOf(placed);
  return (
    <div className="step">
      <div className="step-body">
        <div className="step-line"><span className="step-no">{placed.index + 1}</span><span className="step-text">{placed.step.text}</span></div>
        {length && <div className="step-note">{length}</div>}
      </div>
      <StepPicture placed={placed} />
    </div>
  );
}

type CookStepProps = {
  placed: Placed;
  needs: Placed[];
  ingredients: Ingredient[];
  cook: Cook;
  now: number;
  onChange: (change: (cook: Cook) => Cook) => void;
};

/** A step keeps its height in every state, so ticking one never moves the others. */
function CookStep({ placed, needs, ingredients, cook, now, onChange }: CookStepProps) {
  const { step, index } = placed;
  const waitingFor = needs.filter((p) => !cook.done[p.step.key]);
  const done = !!cook.done[step.key];
  const end = cook.timers[step.key] as number | undefined;
  const ready = waitingFor.length === 0;
  const up = end !== undefined && end <= now;
  const state = done ? 'done' : up ? 'up' : end !== undefined ? 'running' : ready ? 'ready' : 'waiting';
  const uses = ingredientsIn(step.text, ingredients).map((i) => `${i.amount} ${i.name.split(',')[0]}`.trim()).join(', ');
  const timed = step.handsOff && step.minutes > 0;
  const numbers = waitingFor.map((p) => p.index + 1);

  const note = {
    done: lengthOf(placed),
    up: 'Time’s up, check it',
    running: `${minutesLeft(end ?? 0, now)} min left`,
    ready: lengthOf(placed),
    waiting: `After ${numbers.length > 1 ? 'steps' : 'step'} ${numbers.join(' and ')}`,
  }[state];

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
        {uses && <div className="step-note">{uses}</div>}
        {(needs.length > 0 || step.minutes > 0) && (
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
      </div>
      <StepPicture placed={placed} />
    </div>
  );
}
