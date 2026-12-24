'use client';

import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/client/api';
import { loadCooks, pruneCook, storeCooks, type Cook, type Cooks } from '@/lib/client/cooking';
import { hostOf } from '@/lib/format';
import type { Recipe, RecipeInput, RecipeSummary } from '@/lib/types';
import { Toast } from './Toast';

export type SortKey = 'title' | 'category' | 'minutes';
export type View = { query: string; category: string; maxMinutes: number; source: string; sort: SortKey; direction: 1 | -1 };
export const EVERYTHING: View = { query: '', category: '', maxMinutes: 0, source: '', sort: 'title', direction: 1 };

type ToastState = { message: string; undo?: () => Promise<void> };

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
  importing: string;
  importError: { message: string; link: string } | null;
  importLink: (link: string) => Promise<void>;
  clearImportError: () => void;
  cooks: Cooks;
  setCook: (id: string, cook: Cook | null) => void;
  now: number;
  say: (message: string, undo?: () => Promise<void>) => void;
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
  const [importing, setImporting] = useState('');
  const [importError, setImportError] = useState<Library['importError']>(null);
  const [cooks, setCooks] = useState<Cooks>({});
  const [now, setNow] = useState(0);
  const [toast, setToast] = useState<ToastState | null>(null);
  const busy = useRef(false);

  const reload = useCallback(() => {
    setLoadError('');
    api.list().then(setRecipes, (e: Error) => setLoadError(e.message));
  }, []);
  useEffect(reload, [reload]);

  useEffect(() => {
    setNow(Date.now());
    setCooks(loadCooks());
    const sync = (e: StorageEvent) => e.key?.startsWith('scrumptious.') && setCooks(loadCooks());
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const waiting = Object.values(cooks).some((c) => Object.values(c.timers).some((end) => end > now));
  useEffect(() => {
    if (!waiting) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [waiting]);

  useEffect(() => {
    if (!toast) return;
    const hide = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(hide);
  }, [toast]);

  const say = useCallback((message: string, undo?: () => Promise<void>) => setToast({ message, undo }), []);
  const setView = useCallback((change: Partial<View>) => changeView((v) => ({ ...v, ...change })), []);

  const setCook = useCallback((id: string, cook: Cook | null) => {
    setNow(Date.now());
    // Start from storage, so another tab's progress isn't overwritten.
    const { [id]: _, ...others } = loadCooks();
    const next = cook ? { ...others, [id]: cook } : others;
    storeCooks(next);
    setCooks(next);
  }, []);

  const remember = useCallback((recipe: Recipe) => {
    setCache((c) => ({ ...c, [recipe.id]: recipe }));
    setRecipes((all) => all && [summary(recipe), ...all.filter((r) => r.id !== recipe.id)]);
  }, []);
  const forget = useCallback((id: string) => {
    setCache(({ [id]: _, ...rest }) => rest);
    setRecipes((all) => all && all.filter((r) => r.id !== id));
  }, []);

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
    const cook = loadCooks()[recipe.id];
    setCook(recipe.id, null);
    router.push('/');
    forget(recipe.id);
    say(`Deleted ${recipe.title}`, async () => {
      remember(await api.save(recipe.id, recipe));
      if (cook) setCook(recipe.id, cook);
    });
  }, [forget, remember, router, say, setCook]);

  const importLink = useCallback(async (link: string) => {
    if (busy.current) return;
    busy.current = true;
    const host = hostOf(link);
    setImporting(host);
    setImportError(null);
    try {
      const { recipe, existed } = await api.import(link);
      remember(recipe);
      setView({ query: '' });
      router.push(`/recipes/${recipe.id}`);
      if (existed) say('You already have this one');
      else {
        say(`Added from ${host}`, async () => {
          await api.remove(recipe.id);
          router.push('/');
          forget(recipe.id);
        });
      }
    } catch (error) {
      setImportError({ message: (error as Error).message, link });
    } finally {
      busy.current = false;
      setImporting('');
    }
  }, [forget, remember, router, say, setView]);

  const undo = toast?.undo;
  const library = useMemo<Library>(() => ({
    recipes, loadError, reload, view, setView, open, opened: (id) => cache[id], save, remove,
    importing, importError, importLink, clearImportError: () => setImportError(null), cooks, setCook, now, say,
  }), [recipes, loadError, reload, view, setView, open, cache, save, remove, importing, importError, importLink, cooks, setCook, now, say]);

  return (
    <Context.Provider value={library}>
      {children}
      {toast && (
        <Toast
          message={toast.message}
          onUndo={undo && (() => {
            setToast(null);
            undo().catch((e: Error) => say(e.message));
          })}
        />
      )}
    </Context.Provider>
  );
}
