'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/client/api';
import { useGroceries, type Groceries } from '@/lib/client/groceries';
import { loadCooks, pruneCook, storeCooks, type Cook, type Cooks } from '@/lib/client/cooking';
import { usePhotos, type Photos } from '@/lib/client/photos';
import { keepLast, lastSettings, wearTheme } from '@/lib/client/settings';
import { hostOf } from '@/lib/format';
import type { Recipe, RecipeInput, RecipeSummary, Settings } from '@/lib/types';

export type SortKey = 'title' | 'category' | 'source' | 'minutes';
export type View = { query: string; categories: string[]; maxMinutes: number; sources: string[]; sort: SortKey; direction: 1 | -1 };
export const EVERYTHING: View = { query: '', categories: [], maxMinutes: 0, sources: [], sort: 'title', direction: 1 };

export type Progress = { host: string; stage: string; fraction: number };

type Library = {
  recipes: RecipeSummary[] | null;
  loadError: string;
  reload: () => void;
  /** Search, filters and sort live here so they survive opening a recipe and coming back. */
  view: View;
  setView: (change: Partial<View>) => void;
  open: (id: string) => Promise<Recipe>;
  opened: (id: string) => Recipe | undefined;
  save: (input: RecipeInput, id?: string) => Promise<Recipe>;
  remove: (recipe: Recipe) => Promise<void>;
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
  say: (text: string) => void;
};

const Context = createContext<Library | null>(null);

export function useLibrary(): Library {
  const library = useContext(Context);
  if (!library) throw new Error('useLibrary needs a LibraryProvider above it');
  return library;
}

const summary = (r: Recipe): RecipeSummary => ({
  id: r.id, title: r.title, category: r.category, minutes: r.minutes, source: r.source, link: r.link,
  ingredients: r.ingredients.map((i) => i.name), stepCount: r.steps.length,
});

export function LibraryProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [recipes, setRecipes] = useState<RecipeSummary[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [view, changeView] = useState(EVERYTHING);
  const [cache, setCache] = useState<Record<string, Recipe>>({});
  const [importing, setImporting] = useState<Progress | null>(null);
  const [importError, setImportError] = useState<Library['importError']>(null);
  const [cooks, setCooks] = useState<Cooks>({});
  const [now, setNow] = useState(0);
  const [toast, setToast] = useState('');
  const [settings, showSettings] = useState<Settings>({ measurements: 'american', pictures: false, theme: 'panels' });
  const busy = useRef(false);
  const groceries = useGroceries(setToast);

  const reload = useCallback(() => {
    setLoadError('');
    api.list().then(setRecipes, (e: Error) => setLoadError(e.message));
  }, []);
  useEffect(reload, [reload]);

  // The last known settings show at once, then the saved ones, which every device shares.
  const keepSettings = useCallback((next: Settings) => {
    showSettings(next);
    keepLast(next);
    wearTheme(next.theme);
  }, []);
  useEffect(() => {
    const last = lastSettings();
    if (last?.measurements) keepSettings({ measurements: last.measurements, pictures: last.pictures === true, theme: last.theme ?? 'panels' });
    api.settings().then(keepSettings, () => {}); // The last known ones will do.
  }, [keepSettings]);
  const setSettings = useCallback((next: Settings) => {
    const before = settings;
    keepSettings(next);
    api.saveSettings(next).catch((e: Error) => {
      keepSettings(before);
      setToast(e.message);
    });
  }, [settings, keepSettings]);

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
    const hide = setTimeout(() => setToast(''), 5000);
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

  const remember = useCallback((recipe: Recipe) => {
    setCache((c) => ({ ...c, [recipe.id]: recipe }));
    setRecipes((all) => all && [summary(recipe), ...all.filter((r) => r.id !== recipe.id)]);
  }, []);

  const photos = usePhotos(remember, setToast);

  const open = useCallback(async (id: string) => {
    const recipe = await api.get(id);
    setCache((c) => ({ ...c, [id]: recipe }));
    return recipe;
  }, []);

  const save = useCallback(async (input: RecipeInput, id?: string) => {
    const recipe = id ? await api.save(id, input) : await api.create(input);
    remember(recipe);
    const cook = loadCooks()[recipe.id];
    if (cook) setCook(recipe.id, pruneCook(cook, recipe));
    return recipe;
  }, [remember, setCook]);

  const remove = useCallback(async (recipe: Recipe) => {
    await api.remove(recipe.id);
    setCook(recipe.id, null);
    router.push('/');
    setRecipes((all) => all && all.filter((r) => r.id !== recipe.id));
  }, [router, setCook]);

  const importLink = useCallback(async (link: string) => {
    if (busy.current) return;
    busy.current = true;
    const host = hostOf(link);
    setImporting({ host, stage: 'Opening the page', fraction: 0 });
    setImportError(null);
    try {
      const { recipe, existed } = await api.import(link, (stage, fraction) => setImporting({ host, stage, fraction }));
      remember(recipe);
      setView({ query: '' });
      router.push(`/recipes/${recipe.id}`);
      if (existed) setToast('You already have this one');
    } catch (error) {
      setImportError({ message: (error as Error).message, link });
    } finally {
      busy.current = false;
      setImporting(null);
    }
  }, [remember, router, setView]);

  const library = useMemo<Library>(() => ({
    recipes, loadError, reload, view, setView, open, opened: (id) => cache[id], save, remove,
    importing, importError, importLink, clearImportError: () => setImportError(null), cooks, setCook, now, settings, setSettings, groceries, photos, say: setToast,
  }), [recipes, loadError, reload, view, setView, open, cache, save, remove, importing, importError, importLink, cooks, setCook, now, settings, setSettings, groceries, photos]);

  return (
    <Context.Provider value={library}>
      {children}
      {toast && <div className="toast" role="status">{toast}</div>}
    </Context.Provider>
  );
}
