'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { api } from '@/lib/client/api';
import { loadCooks, pruneCook, storeCooks, type Cook, type Cooks } from '@/lib/client/cooking';
import { go, staying } from '@/lib/client/navigate';
import { usePhotos, type Photos } from '@/lib/client/photos';
import { keepLast, lastSettings, wearTheme } from '@/lib/client/settings';
import { seen, store } from '@/lib/client/store';
import { carried, keepUpdated, useBusy, useCarry } from '@/lib/client/update';
import { count, hostOf } from '@/lib/format';
import { cleanRecipe } from '@/lib/recipe';
import type { GroceryChange, GroceryItem, Me, Recipe, RecipeInput, RecipeSummary, Settings } from '@/lib/types';
import { Link } from './Link';

export type SortKey = 'title' | 'category' | 'source' | 'minutes';
export type View = { query: string; categories: string[]; maxMinutes: number; sources: string[]; sort: SortKey; direction: 1 | -1 };
export const EVERYTHING: View = { query: '', categories: [], maxMinutes: 0, sources: [], sort: 'title', direction: 1 };

export type Progress = { host: string; stage: string; fraction: number };
/** A message at the bottom of the screen, perhaps with somewhere to go. */
type Toast = { no: number; text: string; link?: { href: string; label: string } };
const showFor = (toast: Toast) => (toast.link ? 10_000 : 5000);
/** Its last moments, in which it fades. The same as in globals.css. */
const LEAVING = 200;
let toasts = 0;
export type Groceries = { /** Null until the list is known. */ items: GroceryItem[] | null; change: (change: GroceryChange) => void };

type Library = {
  me: Me | null;
  recipes: RecipeSummary[] | null;
  loadError: string;
  reload: () => void;
  /** Search, filters and sort live here so they survive opening a recipe and coming back. */
  view: View;
  setView: (change: Partial<View>) => void;
  /** The whole recipes this device has, by id. Usually all of them. */
  copies: Record<string, Recipe>;
  /** Shows the recipe as saved at once, and sends it after. Throws when something in it isn't right. */
  save: (input: RecipeInput, id?: string) => Recipe;
  remove: (id: string) => void;
  /** Takes a picture that couldn't be saved out of the recipe that has it, and says so. */
  dropPicture: (picture: string, why: string) => void;
  importing: Progress | null;
  importError: { message: string; link: string } | null;
  importLink: (link: string) => Promise<void>;
  clearImportError: () => void;
  cooks: Cooks;
  /** Pass a function to change the latest progress, however quickly taps follow each other. */
  setCook: (id: string, change: Cook | null | ((cook: Cook) => Cook)) => void;
  now: number;
  settings: Settings;
  setSettings: (settings: Settings) => void;
  groceries: Groceries;
  photos: Photos;
  /** Reads photos, then opens the list to approve, or says it is ready if the person has gone elsewhere. */
  addPhotos: (files: File[]) => Promise<void>;
  say: (text: string, link?: Toast['link']) => void;
};

const Context = createContext<Library | null>(null);

export function useLibrary(): Library {
  const library = useContext(Context);
  if (!library) throw new Error('useLibrary needs a LibraryProvider above it');
  return library;
}

const FIRST_SETTINGS: Settings = { measurements: 'american', pictures: false, theme: 'panels' };

export function LibraryProvider({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(store.subscribe, store.state, store.first);
  const { list: recipes, copies, groceries: items, settings: known } = useMemo(() => seen(state), [state]);
  const [view, changeView] = useState(EVERYTHING);
  const [importing, setImporting] = useState<Progress | null>(null);
  const [importError, setImportError] = useState<Library['importError']>(null);
  const [cooks, setCooks] = useState<Cooks>({});
  const [now, setNow] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);
  const [last, setLast] = useState(FIRST_SETTINGS);
  const busy = useRef(false);
  const say = useCallback<Library['say']>((text, link) => setToast({ no: (toasts += 1), text, link }), []);

  useEffect(() => store.start(say), [say]);

  // A newer version of the app takes over by itself, and opens as this one was.
  useEffect(keepUpdated, []);
  useBusy(importing !== null || toast !== null);
  useCarry('view', view);
  useCarry('importError', importError);
  useEffect(() => {
    const before = carried<View>('view');
    if (before) changeView({ ...EVERYTHING, ...before });
    setImportError(carried<Library['importError']>('importError') ?? null);
  }, []);

  // The last known settings show at once, then the saved ones, which every device shares.
  const settings = known ?? last;
  useEffect(() => {
    const kept = lastSettings();
    if (kept?.measurements) setLast({ measurements: kept.measurements, pictures: kept.pictures === true, theme: kept.theme ?? 'panels' });
  }, []);
  useEffect(() => {
    if (!known) return;
    keepLast(known);
    wearTheme(known.theme);
  }, [known]);
  const setSettings = useCallback((next: Settings) => store.change({ kind: 'settings', settings: next }), []);

  const groceries = useMemo<Groceries>(() => ({ items, change: (change) => store.change({ kind: 'groceries', change }) }), [items]);

  useEffect(() => {
    setNow(Date.now());
    setCooks(loadCooks());
    const sync = (e: StorageEvent) => e.key?.startsWith('scrumptious.') && setCooks(loadCooks());
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  // Browsers outline a menu even when it was clicked. The styles use this mark to
  // keep that outline for people moving around with the Tab key.
  useEffect(() => {
    const root = document.documentElement;
    const clicked = () => { root.dataset.pointer = ''; };
    const typed = (e: KeyboardEvent) => { if (e.key === 'Tab') delete root.dataset.pointer; };
    document.addEventListener('pointerdown', clicked, true);
    document.addEventListener('keydown', typed, true);
    return () => {
      document.removeEventListener('pointerdown', clicked, true);
      document.removeEventListener('keydown', typed, true);
    };
  }, []);

  const waiting = Object.values(cooks).some((c) => Object.values(c.timers).some((end) => end > now));
  useEffect(() => {
    if (!waiting) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [waiting]);

  useEffect(() => {
    if (!toast) return;
    const hide = setTimeout(() => setToast(null), showFor(toast));
    return () => clearTimeout(hide);
  }, [toast]);

  const setView = useCallback((change: Partial<View>) => changeView((v) => ({ ...v, ...change })), []);

  const setCook = useCallback<Library['setCook']>((id, change) => {
    setNow(Date.now());
    // Start from storage, so another tab's progress isn't overwritten.
    const { [id]: current = { done: {}, timers: {} }, ...others } = loadCooks();
    const cook = typeof change === 'function' ? change(current) : change;
    const next = cook ? { ...others, [id]: cook } : others;
    storeCooks(next);
    setCooks(next);
  }, []);

  const photos = usePhotos(store.add, say);
  const readPhotos = photos.add;
  const addPhotos = useCallback(async (files: File[]) => {
    const stayed = staying();
    const found = await readPhotos(files);
    if (found === null || window.location.pathname === '/photos') return;
    if (stayed()) go('/photos');
    else say(found ? `${count(found, 'recipe')} from your photos to approve` : 'No recipes found in your photos', { href: '/photos', label: found ? 'See them' : 'See why' });
  }, [readPhotos, say]);

  const save = useCallback((input: RecipeInput, id?: string) => {
    const recipe: Recipe = { ...cleanRecipe(input), id: id ?? crypto.randomUUID() };
    store.change({ kind: 'save', recipe });
    const cook = loadCooks()[recipe.id];
    if (cook) setCook(recipe.id, pruneCook(cook, recipe));
    return recipe;
  }, [setCook]);

  const remove = useCallback((id: string) => {
    store.change({ kind: 'remove', id });
    setCook(id, null);
  }, [setCook]);

  const dropPicture = useCallback<Library['dropPicture']>((picture, why) => {
    const without = <T extends { picture: string }>(x: T): T => (x.picture === picture ? { ...x, picture: '' } : x);
    for (const recipe of Object.values(seen(store.state()).copies)) {
      if (recipe.picture !== picture && !recipe.steps.some((s) => s.picture === picture)) continue;
      store.change({ kind: 'save', recipe: { ...without(recipe), steps: recipe.steps.map(without) } });
      say(`A picture of ${recipe.title} wasn’t saved. ${why}`, { href: `/recipes/${recipe.id}/edit`, label: 'Edit' });
    }
  }, [say]);

  const importLink = useCallback(async (link: string) => {
    if (busy.current) return say('Still adding the last recipe. Try this one again when it’s done.');
    busy.current = true;
    const stayed = staying();
    const host = hostOf(link);
    setImporting({ host, stage: 'Opening the page', fraction: 0 });
    setImportError(null);
    setView({ query: '' }); // The list can be searched meanwhile.
    try {
      const { recipe, existed } = await api.import(link, (stage, fraction) => setImporting({ host, stage, fraction }), (changed) => {
        // Unless it was deleted meanwhile.
        if (store.state().saved.copies[changed.id]) store.add(changed);
      });
      store.add(recipe);
      if (stayed()) {
        go(`/recipes/${recipe.id}`);
        if (existed) say('You already have this one');
      } else {
        say(existed ? `You already have ${recipe.title}` : `Added ${recipe.title}`, { href: `/recipes/${recipe.id}`, label: 'Open' });
      }
    } catch (error) {
      setImportError({ message: (error as Error).message, link });
      if (!stayed() && window.location.pathname !== '/') say(`Couldn’t add the recipe from ${host}`, { href: '/', label: 'See why' });
    } finally {
      busy.current = false;
      setImporting(null);
    }
  }, [say, setView]);

  const library = useMemo<Library>(() => ({
    me: state.me, recipes, loadError: state.error, reload: store.refresh, view, setView, copies, save, remove, dropPicture,
    importing, importError, importLink, clearImportError: () => setImportError(null), cooks, setCook, now, settings, setSettings, groceries, photos, addPhotos, say,
  }), [state.me, recipes, state.error, view, setView, copies, save, remove, dropPicture, importing, importError, importLink, cooks, setCook, now, settings, setSettings, groceries, photos, addPhotos, say]);

  return (
    <Context.Provider value={library}>
      {children}
      {toast && (
        <div key={toast.no} className="toast passing" role="status" style={{ animationDelay: `0s, ${showFor(toast) - LEAVING}ms` }}>
          {toast.text}
          {toast.link && <Link href={toast.link.href} onClick={() => setToast(null)}>{toast.link.label}</Link>}
        </div>
      )}
    </Context.Provider>
  );
}
