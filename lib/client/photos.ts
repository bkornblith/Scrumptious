import { useCallback, useEffect, useRef, useState } from 'react';
import { gather, isOpen, join, type Found, type PhotoRecipe } from '../photos';
import type { Recipe } from '../types';
import { api } from './api';

/** Photos read at the same time. */
const AT_ONCE = 3;
const MOST = 20;

/** A photo being read, or read. `url` shows it, on this device only. */
export type Photo = { file: File; url: string; state: 'reading' | 'read' | 'empty' | 'failed'; problem?: string };

export type Photos = {
  photos: Photo[];
  reading: boolean;
  found: Found[];
  saving: boolean;
  error: string;
  /** Resolves once they are all read, with how many recipes there are to approve. Null when there was nothing to read, or it was all thrown away. */
  add: (files: File[]) => Promise<number | null>;
  retry: (photo: number) => Promise<void>;
  change: (key: number, recipe: PhotoRecipe) => void;
  keep: (key: number, keep: boolean) => void;
  /** Joins a recipe with the one above it, when it carries on from there. */
  joinAbove: (key: number) => void;
  split: (key: number) => void;
  /** Saves the ones to keep and answers with those that were saved. Stops at the first problem. */
  save: () => Promise<Recipe[]>;
  clear: () => void;
};

export const isPhoto = (file: File) => file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);

export function usePhotos(onSaved: (recipe: Recipe) => void, say: (text: string) => void): Photos {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [found, setFound] = useState<Found[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const all = useRef<Photo[]>([]);
  const lastKey = useRef(0);
  /** Goes up when everything is thrown away, so that late answers are too. */
  const round = useRef(0);

  const show = useCallback((next: Photo[]) => {
    all.current = next;
    setPhotos(next);
  }, []);

  /** Reads the photos at these places, and puts what is in them at the end of the list. */
  const read = useCallback(async (places: number[]): Promise<number | null> => {
    const now = round.current;
    const answers = new Map<number, PhotoRecipe[]>();
    const mark = (place: number, part: Partial<Photo>) => show(all.current.map((p, i) => (i === place ? { ...p, ...part } : p)));
    const waiting = [...places];
    const work = async () => {
      for (let place = waiting.shift(); place !== undefined; place = waiting.shift()) {
        try {
          const recipes = await api.readPhoto(all.current[place].file);
          if (round.current !== now) return;
          answers.set(place, recipes);
          mark(place, { state: recipes.length ? 'read' : 'empty' });
        } catch (problem) {
          if (round.current !== now) return;
          mark(place, { state: 'failed', problem: (problem as Error).message });
        }
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    if (round.current !== now) return null;
    const next = gather([...answers].sort(([a], [b]) => a - b).map(([photo, recipes]) => ({ photo, recipes })), lastKey.current);
    lastKey.current += [...answers.values()].flat().length;
    setFound((before) => [...before, ...next]);
    return next.length;
  }, [show]);

  const add = useCallback(async (files: File[]): Promise<number | null> => {
    const chosen = files.filter(isPhoto);
    if (!chosen.length) {
      if (files.length) say('Those aren’t photos. Try JPEG or PNG files.');
      return null;
    }
    const room = chosen.slice(0, MOST);
    if (room.length < chosen.length) say(`Reading the first ${MOST} photos. Add the rest after these.`);
    const first = all.current.length;
    show([...all.current, ...room.map((file): Photo => ({ file, url: URL.createObjectURL(file), state: 'reading' }))]);
    return read(room.map((_, i) => first + i));
  }, [read, say, show]);

  const retry = useCallback(async (place: number) => {
    show(all.current.map((p, i) => (i === place ? { ...p, state: 'reading', problem: undefined } : p)));
    await read([place]);
  }, [read, show]);

  const clear = useCallback(() => {
    round.current += 1;
    for (const p of all.current) URL.revokeObjectURL(p.url);
    show([]);
    setFound([]);
    setError('');
  }, [show]);

  const update = (key: number, part: Partial<Found>) => setFound((list) => list.map((f) => (f.key === key ? { ...f, ...part } : f)));

  const save = async () => {
    const saved: Recipe[] = [];
    setSaving(true);
    setError('');
    try {
      for (const { key, keep, recipe } of found) {
        if (!keep || isOpen(recipe)) continue;
        const done = await api.savePhotoRecipe(recipe);
        saved.push(done);
        onSaved(done);
        // One that is saved leaves the list, so trying again after a problem doesn't save it twice.
        setFound((list) => list.filter((f) => f.key !== key));
      }
      clear();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setSaving(false);
    }
    return saved;
  };

  const waiting = photos.length > 0;
  useEffect(() => {
    if (!waiting) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [waiting]);

  return {
    photos, found, saving, error, add, retry, save, clear,
    reading: photos.some((p) => p.state === 'reading'),
    change: (key, recipe) => update(key, { recipe }),
    keep: (key, keep) => update(key, { keep }),
    joinAbove: (key) => setFound((list) => list.flatMap((f, i) => (f.key === key ? [] : list[i + 1]?.key === key ? [join(f, list[i + 1])] : [f]))),
    split: (key) => setFound((list) => list.flatMap((f) => (f.key === key && f.pieces ? f.pieces : [f]))),
  };
}
