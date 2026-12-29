'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import { forServings, plainFractions } from '@/lib/amounts';
import { idsFor, isWater, itemFor } from '@/lib/groceries';
import { hasTimerUp, minutesLeft, toggleStep, toggleTimer, type Cook } from '@/lib/client/cooking';
import { fade, scrollGently, seenFrom } from '@/lib/client/motion';
import { carried, useCarry } from '@/lib/client/update';
import { onlyIngredient } from '@/lib/ingredient';
import { APP_NAME, duration, hostOf } from '@/lib/format';
import { nextStep, plan, requirements, type Placed } from '@/lib/plan';
import { stepAmounts, type Place } from '@/lib/stepAmounts';
import { aroundTime } from '@/lib/times';
import type { Ingredient, Note, NoteKind, Recipe } from '@/lib/types';
import { BackLink } from './BackLink';
import { ConfirmButton } from './ConfirmButton';
import { useLibrary } from './Library';
import { Link } from './Link';
import { Picture } from './Picture';
import { useRecipe } from './useRecipe';
import { Working } from './Working';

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
  const { recipes, cooks, setCook, now, settings, groceries } = useLibrary();
  const [chosenServes, setServes] = useState(() => carried<number>('serves') ?? 0);
  useCarry('serves', chosenServes);
  const serves = chosenServes || recipe.serves;
  const cook = cooks[recipe.id] as Cook | undefined;
  const blocks = useMemo(() => plan(recipe.steps), [recipe]);
  const needs = useMemo(() => requirements(blocks), [blocks]);
  const ingredients = useMemo(
    () => recipe.ingredients.map((i) => onlyIngredient(i)).map((i) => ({
      ...forServings(i, serves / recipe.serves, settings.measurements),
      written: forServings(i, 1, settings.measurements).amount,
      section: i.section,
    })),
    [recipe, serves, settings],
  );

  useEffect(() => {
    document.title = `${recipe.title} · ${APP_NAME}`;
  }, [recipe.title]);

  const { shown, left, notes } = useMemo(() => {
    const amounts = (texts: string[], tips?: string[]) => stepAmounts(texts, recipe.ingredients.map(onlyIngredient), serves / recipe.serves, settings.measurements, tips);
    const { steps, left } = amounts(recipe.steps.map((s) => s.text), recipe.notes.filter((n) => n.kind !== 'storage').map((n) => n.text));
    // Amounts in a tip follow the servings and measurements too. Each stands by itself.
    return { shown: steps, left, notes: recipe.notes.map((n) => ({ ...n, text: amounts([n.text]).steps[0].plain })) };
  }, [recipe, serves, settings]);
  const { ahead, tips, storage, tipsOf } = useMemo(() => {
    const of = (kind: NoteKind) => notes.filter((n) => n.kind === kind);
    return {
      ahead: of('ahead'),
      storage: of('storage'),
      tips: of('tip').filter((n) => n.after === null),
      tipsOf: (key: number) => of('tip').filter((n) => n.after === key),
    };
  }, [notes]);

  const doneCount = cook ? recipe.steps.filter((s) => cook.done[s.key]).length : 0;
  const allDone = doneCount === recipe.steps.length;
  const timers = cook ? recipe.steps.flatMap((s, i) => (cook.timers[s.key] ? [{ no: i + 1, end: cook.timers[s.key] }] : [])) : [];
  const elsewhere = recipes?.find((r) => r.id !== recipe.id && cooks[r.id] && hasTimerUp(cooks[r.id], now));

  const ids = useMemo(() => idsFor(recipe), [recipe]);
  const onList = new Set(groceries.items?.map((i) => i.id));
  const toBuy = ids.flatMap((id, n) => (isWater(recipe.ingredients[n]) ? [] : [n]));
  const allOn = toBuy.every((n) => onList.has(ids[n]));
  const someOn = ids.some((id) => onList.has(id));
  const put = (which: number[], servings = serves) => groceries.change({ put: which.map((n) => itemFor(recipe, n, servings)) });
  const changeServes = (next: number) => {
    setServes(next);
    // What is already on the list is for this meal, so it follows.
    if (someOn) put(ids.flatMap((id, n) => (onList.has(id) ? [n] : [])), next);
  };

  const firstBlock = useRef<HTMLDivElement>(null);
  const unnamed = useRef<HTMLDivElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const start = () => {
    fade(() => setCook(recipe.id, { done: {}, timers: {}, total: recipe.steps.length }), () => {
      // What no step names is said right above the first, so it comes into view with it, unless it would push the step away.
      const notice = unnamed.current;
      (notice && notice.offsetHeight < innerHeight * 0.3 ? notice : firstBlock.current)?.scrollIntoView({ block: 'start', behavior: 'instant' });
      // The button that was pressed is gone, so the keyboard and screen readers go on from the first step too.
      firstBlock.current?.querySelector<HTMLElement>('.step-check')?.focus({ preventScroll: true });
    });
  };
  const stop = () => {
    fade(() => setCook(recipe.id, null), () => {
      scrollTo({ top: 0, behavior: 'instant' });
      startButton.current?.focus({ preventScroll: true });
    });
  };
  /** Ticking a step goes on to the next one. Taking a tick away stays where it is. */
  const tick = (key: number) => {
    setCook(recipe.id, (c) => toggleStep(c, key));
    if (!cook || cook.done[key]) return;
    const next = nextStep(blocks, key, (k) => k === key || !!cook.done[k], (k) => cook.timers[k] > Date.now());
    if (next !== undefined) goToStep(key, next);
  };

  return (
    <main className="page full">
      <div className="bar">
        <BackLink />
        <div className="bar-actions">
          <Working />
          <Link className="action" href={`/recipes/${recipe.id}/edit`}>Edit</Link>
          {!cook && recipe.steps.length > 0 && (
            <button ref={startButton} className="primary" onClick={start}>Start cooking</button>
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
        <div className="part">
          {settings.pictures && recipe.picture && <Picture className="main-picture" name={recipe.picture} sketched={settings.theme === 'sketchbook'} alt={recipe.title} />}
          <h2>Ingredients</h2>
          <section className="ingredients" aria-label="Ingredients">
            <div className="ingredients-bar">
              <div className="serves">
                <button aria-label="Fewer servings" disabled={serves === 1} onClick={() => changeServes(serves - 1)}>−</button>
                <span aria-live="polite">Serves {serves}</span>
                <button aria-label="More servings" onClick={() => changeServes(serves + 1)}>+</button>
              </div>
              {/* Cooking and shopping stay apart: while cooking, ingredients are only for reading. */}
              {!cook && toBuy.length > 0 && (allOn
                ? <Link className="action" href={`/groceries?from=${recipe.id}`}>See list</Link>
                : <button className="action" onClick={() => put(toBuy.filter((n) => !onList.has(ids[n])))}>Add all to list</button>)}
            </div>
            {ingredients.map((i, n) => (
              <Fragment key={n}>
                {i.section && i.section !== ingredients[n - 1]?.section && <h2 className="ingredient-section">{i.section}</h2>}
                <IngredientLine
                  {...i}
                  rewritten={settings.theme !== 'panels' && i.amount !== i.written}
                  onList={onList.has(ids[n])}
                  onTap={cook ? undefined : () => (onList.has(ids[n]) ? groceries.change({ remove: [ids[n]] }) : put([n]))}
                />
              </Fragment>
            ))}
          </section>
        </div>

        <div className="part">
          <h2>Steps</h2>
          <section className="steps" aria-label="Steps">
            <NoteGroup label="Make ahead" notes={ahead} place="before" />
            {/* The catch: what no step seems to use is said here, so it is never forgotten. */}
            {cook && left.length > 0 && (
              <NoteGroup ref={unnamed} label="Not named in a step" notes={[{ kind: 'tip', text: left.join(', '), after: null }]} place="before" />
            )}
            {blocks.map((block, n) => (
              <div key={block[0][0].step.key} ref={n === 0 ? firstBlock : undefined} className={block.length > 1 ? 'block together' : 'block'}>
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
                            text={shown[placed.index].text}
                            marks={shown[placed.index].marks}
                            cook={cook}
                            now={now}
                            onTick={() => tick(placed.step.key)}
                            onChange={(change) => setCook(recipe.id, change)}
                          />
                        ) : (
                          <ReadStep key={placed.step.key} placed={placed} text={shown[placed.index].plain} tips={tipsOf(placed.step.key)} />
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

/**
 * The next step glides to where the ticked one was, so your eyes and your finger can stay there. When that was far down
 * the screen, it goes a bit higher, so there is room for what follows.
 */
function goToStep(from: number, to: number) {
  const find = (key: number) => document.getElementById(`step-${key}`)?.closest<HTMLElement>('.step');
  const ticked = find(from);
  const was = ticked ? seenFrom(ticked) : 0;
  requestAnimationFrame(() => {
    const step = find(to);
    const block = step?.closest('.block');
    if (!step || !block) return;
    // At the start of its block, the words above it that say what goes together stay in view.
    const above = step.getBoundingClientRect().top - block.getBoundingClientRect().top;
    const highest = 18 + (above < 60 ? above : 0);
    scrollGently(step, Math.max(highest, Math.min(was, innerHeight * 0.3)));
    step.querySelector<HTMLElement>('.step-check')?.focus({ preventScroll: true });
  });
}

type IngredientLineProps = { amount: string; written: string; name: string; rewritten: boolean; onList: boolean; onTap?: () => void };

/** Tapping an ingredient puts it on the grocery list, or takes it off again. */
function IngredientLine({ amount, written, name, rewritten, onList, onTap }: IngredientLineProps) {
  const words = <><span>{rewritten ? <Rewritten from={written} to={amount} /> : amount}</span><span>{name}</span></>;
  if (!onTap) return <div className="ingredient">{words}</div>;
  return (
    <button className="ingredient" aria-pressed={onList} aria-label={`${amount} ${name}, on the grocery list`.trim()} onClick={onTap}>
      <span className="ingredient-words">{words}</span>
      <span className={onList ? 'put on' : 'put'}>{onList ? 'on list' : '+'}</span>
    </button>
  );
}

/** Where the recipe is on paper, a new amount is written beside the old one, with fractions as you would write them. */
function Rewritten({ from, to }: { from: string; to: string }) {
  return <><s>{from}</s> <ins>{plainFractions(to)}</ins></>;
}

function StepPicture({ placed: { step, index } }: { placed: Placed }) {
  const { settings } = useLibrary();
  return settings.pictures && step.picture ? <Picture className="step-picture" name={step.picture} sketched={settings.theme === 'sketchbook'} alt={`Step ${index + 1}`} loading="lazy" /> : null;
}

function NoteGroup({ label, notes, place, ref }: { label: string; notes: Note[]; place: 'before' | 'after'; ref?: Ref<HTMLDivElement> }) {
  if (notes.length === 0) return null;
  return (
    <div ref={ref} className={`notes ${place}`}>
      <div className="note-label">{label}</div>
      {notes.map((n, i) => <p key={i}>{n.text}</p>)}
    </div>
  );
}

function Tips({ tips }: { tips: Note[] }) {
  return tips.map((t, i) => <div key={i} className="tip"><span className="note-label">Tip</span> {t.text}</div>);
}

/** The time a step takes stands out in its sentence. It is only written below when the sentence doesn't say it. */
function ReadStep({ placed: { step, index }, text, tips }: { placed: Placed; text: string; tips: Note[] }) {
  const parts = aroundTime(text, step.minutes);
  return (
    <div className="step">
      <div className="step-body">
        <div className="step-line">
          <span className="step-no">{index + 1}</span>
          <span className="step-text">{parts ? <>{parts[0]}<strong>{parts[1]}</strong>{parts[2]}</> : text}</span>
        </div>
        {step.minutes > 0 && !parts && <div className="step-note">{duration(step.minutes)}</div>}
        <Tips tips={tips} />
      </div>
      <StepPicture placed={{ step, index }} />
    </div>
  );
}

type CookStepProps = {
  placed: Placed;
  tips: Note[];
  needs: Placed[];
  /** The sentence with its amounts, and where they are in it. */
  text: string;
  marks: Place[];
  cook: Cook;
  now: number;
  onTick: () => void;
  onChange: (change: (cook: Cook) => Cook) => void;
};

/** A step keeps its height in every state, so ticking one or starting a timer never moves the others. */
function CookStep({ placed, tips, needs, text, marks, cook, now, onTick, onChange }: CookStepProps) {
  const { step, index } = placed;
  const done = !!cook.done[step.key];
  const end = cook.timers[step.key] as number | undefined;
  const ready = needs.every((p) => cook.done[p.step.key]);
  const up = end !== undefined && end <= now;
  const state = done ? 'done' : up ? 'up' : end !== undefined ? 'running' : ready ? 'ready' : 'waiting';
  const parts = aroundTime(text, step.minutes);
  const wait = step.handsOff && step.minutes > 0;
  const left = end === undefined ? '' : up ? 'Time’s up' : `${minutesLeft(end, now)} min left`;
  const tapTimer = () => onChange((c) => toggleTimer(c, step));
  const textId = `step-${step.key}`;

  // Work you stand over has its timer in the sentence, for those who want one. A wait has a button below.
  const inlineTimer = (label: string) =>
    done ? label : (
      <button className={end === undefined ? 'inline-timer' : 'inline-timer timer'} aria-label={end === undefined ? `Start a timer for ${label}` : `${left}, stop timer`} onClick={tapTimer}>
        {/* The words keep their room, so the lines never break differently. */}
        <span className={end === undefined ? undefined : 'kept'}>{label}</span>
        {end !== undefined && <span className="left">{compact(minutesLeft(end, now))}</span>}
      </button>
    );

  return (
    <div className={`step cook ${state}`}>
      <div className="step-body">
        <div className="step-line">
          <button className="step-check" aria-pressed={done} aria-labelledby={textId} onClick={onTick}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none">
              <circle cx="11" cy="11" r="9.5" strokeWidth="1.75" />
              {done
                ? <path d="M6.8 11.4l2.8 2.8 5.6-6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                : <text x="11" y="15" textAnchor="middle" fontSize="11.5" fontWeight="600">{index + 1}</text>}
            </svg>
          </button>
          <span className="step-text">
            {parts
              ? <><Words text={text} marks={marks} end={parts[0].length} />{wait ? <strong>{parts[1]}</strong> : inlineTimer(parts[1])}<Words text={text} marks={marks} from={text.length - parts[2].length} /></>
              : <Words text={text} marks={marks} />}
          </span>
          <span id={textId} hidden>{text}</span>
        </div>
        {wait ? (
          <div className="step-note step-status timed">
            {!done && (
              <button className={end === undefined ? 'action' : 'action timer'} onClick={tapTimer}>
                {left || (parts ? 'Start timer' : `Start ${duration(step.minutes)} timer`)}
              </button>
            )}
          </div>
        ) : (
          step.minutes > 0 && !parts && <div className="step-note step-status">{inlineTimer(duration(step.minutes))}</div>
        )}
        <Tips tips={tips} />
      </div>
      <StepPicture placed={placed} />
    </div>
  );
}

/** Part of a step's sentence, with its amounts in bold. A short one, such as "3 tbsp", is never split over two lines. */
function Words({ text, marks, from = 0, end = text.length }: { text: string; marks: Place[]; from?: number; end?: number }) {
  const inside = marks.filter((m) => m.at >= from && m.end <= end);
  return (
    <>
      {inside.map((m, n) => (
        <Fragment key={m.at}>
          {text.slice(n ? inside[n - 1].end : from, m.at)}
          <b className={m.end - m.at < 16 ? 'amount whole' : 'amount'}>{text.slice(m.at, m.end)}</b>
        </Fragment>
      ))}
      {text.slice(inside.at(-1)?.end ?? from, end)}
    </>
  );
}

/** Time left, short enough to fit where "90 minutes" stood. */
const compact = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`);
