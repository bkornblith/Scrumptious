import { useEffect, useRef } from 'react';
import { staying } from './navigate';
import { store } from './store';

// An app can stay open for days, so it asks whether a newer version is live, and moves to it by loading itself again.
// It only does that in a quiet moment, when nothing would be lost. What the app can't get back by itself is carried along.

const OWN = process.env.APP_VERSION;
const KEPT = 'scrumptious.update';

const ASK_EVERY = 60_000;
/** Once there is a newer version, how often to look for a quiet moment. */
const LOOK_EVERY = 3_000;
/** How long nobody has touched anything. Longer when the cursor is in a field, since people stop to think. */
const QUIET = 10_000;
const QUIET_IN_FIELD = 60_000;
/** A load that brought the old version again isn't repeated right away. */
const TRY_AGAIN = 10 * 60_000;

type Kept = { to: string; at: number; path?: string; scroll?: number; carried?: Record<string, unknown> };

/** What to take along, by name. */
const carrying = new Map<string, () => unknown>();
const busy = new Set<object>();
/** Fields someone typed in. What is in them is lost if the page loads again. */
const typed = new Set<HTMLInputElement | HTMLTextAreaElement>();
let picking = false;
let touched = 0;
let newer = '';

function kept(): Kept | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEPT) ?? 'null');
  } catch {
    return null;
  }
}

/** What the version before this one passed on, until another page is opened. Null when the app was opened in any other way. */
let arrived: Kept | null | undefined;
let stayed = () => true;
function arrival(): Kept | null {
  if (arrived === undefined) {
    const found = kept();
    arrived = found?.carried && found.path === window.location.pathname ? found : null;
    stayed = staying();
    // Only the first load after an update may use it.
    if (found?.carried) sessionStorage.setItem(KEPT, JSON.stringify({ to: found.to, at: found.at }));
  }
  return stayed() ? arrived : null;
}

/** Whether loading the page now would lose or interrupt something. */
function wouldLose(): boolean {
  if (busy.size || picking || !store.safe()) return true;
  for (const field of typed) {
    if (!field.isConnected || !field.value) typed.delete(field);
  }
  // Whatever warns before the page closes, such as an edit that isn't saved, also holds off an update.
  return typed.size > 0 || !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
}

const quiet = () => Date.now() - touched > (document.activeElement?.matches('input, textarea') ? QUIET_IN_FIELD : QUIET);
const mayUpdate = () => document.visibilityState === 'visible' && quiet() && !wouldLose();

/** Which version is live. Empty when there is no answer: without a connection, the page couldn't load either. */
async function ask(): Promise<string> {
  try {
    const response = await fetch('/api/version', { cache: 'no-store' });
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

async function look() {
  if (document.visibilityState !== 'visible' || (newer && !mayUpdate())) return;
  const live = await ask();
  if (!live) return;
  newer = live === OWN ? '' : live;
  if (!newer || !mayUpdate()) return;
  const last = kept();
  if (last?.to === newer && Date.now() - last.at < TRY_AGAIN) return;
  const next: Kept = {
    to: newer, at: Date.now(), path: window.location.pathname, scroll: window.scrollY,
    carried: Object.fromEntries([...carrying].map(([name, value]) => [name, value()])),
  };
  try {
    sessionStorage.setItem(KEPT, JSON.stringify(next));
  } catch {
    return; // Nothing can be carried, so this version stays until the app is opened again.
  }
  window.location.reload();
}

/** Back to where the page was, once it is long enough again. Stops as soon as someone does something. */
function scrollBack() {
  const to = arrival()?.scroll;
  if (!to) return;
  const until = Date.now() + 3000;
  const step = () => {
    if (touched || Date.now() > until) return;
    window.scrollTo({ top: to, behavior: 'instant' });
    if (Math.abs(window.scrollY - to) > 1) requestAnimationFrame(step);
  };
  step();
}

/** Keeps this app at the live version. Call the answer to stop. */
export function keepUpdated(): () => void {
  const listening = new AbortController();
  const on = (name: string, listener: (e: Event) => void) => document.addEventListener(name, listener, { capture: true, passive: true, signal: listening.signal });
  for (const name of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove']) on(name, () => { touched = Date.now(); });
  on('input', ({ target }) => {
    touched = Date.now();
    // The search field is carried along.
    if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !['checkbox', 'radio', 'file'].includes(target.type) && target.id !== 'find')) typed.add(target);
  });
  // Choosing a photo can cover the app for a while, and the choice must still find the page it was made on.
  const files = (e: Event) => e.target instanceof HTMLInputElement && e.target.type === 'file';
  on('pointerdown', () => { picking = false; });
  on('click', (e) => { if (files(e)) picking = true; });
  for (const name of ['change', 'cancel']) on(name, (e) => { if (files(e)) picking = false; });

  let next: ReturnType<typeof setTimeout>;
  const run = async () => {
    clearTimeout(next);
    await look();
    if (listening.signal.aborted) return;
    clearTimeout(next);
    next = setTimeout(run, newer ? LOOK_EVERY : ASK_EVERY);
  };
  on('visibilitychange', run);
  run();
  scrollBack();
  return () => {
    listening.abort();
    clearTimeout(next);
  };
}

/** Holds off an update while something is under way that loading the page would interrupt. */
export function useBusy(on: boolean) {
  useEffect(() => {
    if (!on) return;
    return hold();
  }, [on]);
}

/** The same, for work that goes on when its page is left. Call the answer when it is done. */
export function hold(): () => void {
  const work = {};
  busy.add(work);
  return () => { busy.delete(work); };
}

/** Takes a value along when the app updates itself. `carried` has it afterwards, until another page is opened. */
export function useCarry(name: string, value: unknown) {
  const latest = useRef(value);
  useEffect(() => { latest.current = value; });
  useEffect(() => {
    carrying.set(name, () => latest.current);
    return () => { carrying.delete(name); };
  }, [name]);
}
export const carried = <T>(name: string): T | undefined => arrival()?.carried?.[name] as T | undefined;
