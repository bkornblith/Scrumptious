import { apply, NOTHING, outdated, withAnswer, withoutRecipe, withRecipe, type Change, type Saved } from '../changes';
import type { Me, Recipe } from '../types';
import { api, Refused, Unreachable } from './api';
import { belongsTo, device } from './device';

// Everything on screen comes from here. A change shows at once and is sent after the ones before it. What can't be
// sent yet is kept on the device and tried again, also after the app was closed.

/** `key` puts changes in order, across tabs too. */
type Waiting = { key: string; change: Change };
export type State = { me: Me | null; saved: Saved; waiting: Waiting[]; error: string };

const START: State = { me: null, saved: NOTHING, waiting: [], error: '' };
const FIRST_RETRY = 5_000;
const LAST_RETRY = 60_000;
/** Recipes asked for in one go. */
const AT_ONCE = 40;

let state = START;
const listeners = new Set<() => void>();
let say: (message: string) => void = () => {};
/** Goes up whenever the server has taken a change, so an answer asked for before that isn't believed. */
let taken = 0;
/** Changes the device hasn't stored yet, or can't. */
const unstored = new Set<string>();
let started = false;
let loaded = () => {};
/** Once what the device has is here. Nothing may be written over it before that. */
const ready = new Promise<void>((done) => { loaded = done; });
let sending: Promise<void> | null = null;
/** Something was added while sending, perhaps just too late to be seen. */
let more = false;
let refreshing: Promise<void> | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let wait = FIRST_RETRY;
let count = 0;

function set(part: Partial<State>) {
  state = { ...state, ...part };
  for (const listener of listeners) listener();
}

const ignore = () => {};
/** Writes what changed in `saved` since `before` to the device. */
function keep(before: Saved) {
  const { list, copies, groceries, settings } = state.saved;
  const changed = Object.fromEntries(Object.entries(copies).filter(([id, recipe]) => before.copies[id] !== recipe));
  const gone = Object.keys(before.copies).filter((id) => !copies[id]);
  if (Object.keys(changed).length) device.put('copies', changed).catch(ignore);
  if (gone.length) device.remove('copies', gone).catch(ignore);
  device.put('kept', { list, groceries, settings, me: state.me }).catch(ignore);
}
function save(saved: Saved, part: Partial<State> = {}) {
  const before = state.saved;
  set({ saved, ...part });
  keep(before);
}

async function load() {
  try {
    const [copies, waiting, list, groceries, settings, me] = await Promise.all([
      device.all<Recipe>('copies'), device.all<Waiting>('waiting'), device.get<Saved['list']>('list'),
      device.get<Saved['groceries']>('groceries'), device.get<Saved['settings']>('settings'), device.get<Me | null>('me'),
    ]);
    set({
      me: me ?? null,
      saved: { list: list ?? null, copies: Object.fromEntries(copies.map((r) => [r.id, r])), groceries: groceries ?? null, settings: settings ?? null },
      waiting: [...waiting, ...state.waiting.filter((w) => unstored.has(w.key))],
    });
  } catch {
    // Nothing is kept here, so everything comes from the server.
  }
}

/** Asks the server for everything new. */
function refresh(): Promise<void> {
  refreshing ??= (async () => {
    set({ error: '' });
    try {
      for (;;) {
        const asked = taken;
        const { me, ...answer } = await api.library();
        if (taken !== asked) continue;
        if (state.me && state.me.id !== me.id) {
          // Someone else signed in from another tab.
          await belongsTo(me.id);
          window.location.assign('/');
          return;
        }
        save(withAnswer(state.saved, answer), { me });
        break;
      }
      await fill();
    } catch (e) {
      set({ error: (e as Error).message });
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Gets the recipes this device doesn't have yet, so that opening one never waits. */
async function fill() {
  const ids = outdated(state.saved);
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    const asked = taken;
    const recipes = await api.some(ids.slice(i, i + AT_ONCE));
    // One that was changed or deleted since then isn't put back.
    const wanted = taken === asked ? recipes : recipes.filter((r) => state.saved.list?.some((s) => s.id === r.id && s.version === r.version));
    save({ ...state.saved, copies: { ...state.saved.copies, ...Object.fromEntries(wanted.map((r) => [r.id, r])) } });
  }
}

/** Gets one recipe now, when it is opened before this device has it. */
async function fetchOne(id: string): Promise<void> {
  await ready;
  if (state.saved.copies[id]) return;
  const recipe = await api.get(id);
  if (!state.saved.copies[id]) save({ ...state.saved, copies: { ...state.saved.copies, [id]: recipe } });
}

async function perform(change: Change): Promise<(saved: Saved) => Saved> {
  switch (change.kind) {
    case 'save': {
      const recipe = await api.save(change.recipe);
      return (saved) => withRecipe(saved, recipe);
    }
    case 'remove':
      await api.remove(change.id);
      return (saved) => withoutRecipe(saved, change.id);
    case 'groceries': {
      const groceries = await api.changeGroceries(change.change);
      return (saved) => ({ ...saved, groceries });
    }
    case 'settings': {
      const settings = await api.saveSettings(change.settings);
      return (saved) => ({ ...saved, settings });
    }
  }
}

/** The changes to send, with those that other tabs left. */
async function gather() {
  const settled = new Set(state.waiting.map((w) => w.key).filter((key) => !unstored.has(key)));
  const stored = await device.all<Waiting>('waiting').catch(() => null);
  if (!stored) return;
  // One that was stored before and is gone was sent by another tab. One made since then may be missing from this answer.
  const own = state.waiting.filter((w) => !settled.has(w.key) && !stored.some((s) => s.key === w.key));
  set({ waiting: [...stored, ...own].sort((a, b) => (a.key < b.key ? -1 : 1)) });
}

const oneTabAtATime = (work: () => Promise<void>): Promise<void> => (navigator.locks ? navigator.locks.request('scrumptious.sending', work) : work());

/** Takes one change off the list, with what the server has now. */
async function settle({ key }: Waiting, saved: Saved) {
  taken += 1;
  unstored.delete(key);
  save(saved, { waiting: state.waiting.filter((w) => w.key !== key) });
  await device.remove('waiting', [key]).catch(ignore);
}

async function sendAll() {
  for (;;) {
    more = false;
    await gather();
    const next = state.waiting[0];
    if (!next) return;
    try {
      const done = await perform(next.change);
      wait = FIRST_RETRY;
      await settle(next, done(state.saved));
    } catch (e) {
      if (!(e instanceof Refused)) {
        // Once is enough, however often it is tried.
        if (wait === FIRST_RETRY) say(`${e instanceof Unreachable ? 'No connection' : 'The server has a problem'}. Your changes are kept on this device and will be saved later.`);
        retry = setTimeout(send, wait);
        wait = Math.min(LAST_RETRY, wait * 2);
        more = false;
        return;
      }
      // Sending it again won't help, so what the server has is shown again.
      await settle(next, state.saved);
      say(e.message);
      refresh();
    }
  }
}

function send(): Promise<void> {
  more = true;
  sending ??= (async () => {
    clearTimeout(retry);
    try {
      await ready;
      await oneTabAtATime(sendAll);
    } finally {
      sending = null;
      if (more) send();
    }
  })();
  return sending;
}

/** Shows a change at once, and sends it. */
function change(next: Change) {
  count += 1;
  const waiting = { key: `${String(Date.now()).padStart(15, '0')}.${String(count).padStart(6, '0')}.${crypto.randomUUID()}`, change: next };
  unstored.add(waiting.key);
  set({ waiting: [...state.waiting, waiting] });
  // Stored first, so that closing the app now doesn't lose it.
  device.put('waiting', { [waiting.key]: waiting }).then(() => { unstored.delete(waiting.key); }, ignore).then(() => send());
}

/** The app is on screen again, or back online. */
async function wake() {
  await ready;
  if (document.visibilityState !== 'visible') return;
  send();
  refresh();
}

export const store = {
  /** Loads what this device has, then what the server has. Call the answer to stop listening. */
  start(tell: (message: string) => void): () => void {
    say = tell;
    if (!started) {
      started = true;
      load().then(() => { loaded(); wake(); });
    }
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
    };
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  state: () => state,
  first: () => START,
  refresh,
  fetchOne,
  change,
  /** Takes in a recipe the server has just saved. */
  add(recipe: Recipe) {
    taken += 1;
    save(withRecipe(state.saved, recipe));
  },
  /** Whether the page can load again without losing a change or sending one twice. Changes that wait on the device are fine. */
  safe: () => !sending && unstored.size === 0,
  /** Sends what is left, and says whether everything is sent. */
  async finish(): Promise<boolean> {
    await send();
    return state.waiting.length === 0;
  },
};

/** What the server has, with the changes it doesn't have yet. */
export const seen = ({ saved, waiting }: State): Saved => waiting.reduce((now, w) => apply(now, w.change), saved);
