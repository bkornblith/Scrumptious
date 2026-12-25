import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { changed } from '../groceries';
import type { GroceryChange, GroceryItem } from '../types';
import { api, Unreachable } from './api';

export type Groceries = {
  /** Null until the list has loaded. */
  items: GroceryItem[] | null;
  error: string;
  reload: () => void;
  change: (change: GroceryChange) => void;
};

const RETRY = 5000;

/**
 * The grocery list. A change shows at once and is sent after the ones before it.
 * Shops have bad reception, so changes that can't be sent wait and are tried again.
 */
export function useGroceries(say: (message: string) => void): Groceries {
  const [saved, setSaved] = useState<GroceryItem[] | null>(null);
  const [waiting, setWaiting] = useState<GroceryChange[]>([]);
  const [error, setError] = useState('');
  const queue = useRef<GroceryChange[]>([]);
  const sending = useRef(false);
  const offline = useRef(false);
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Goes up with every change, so a list asked for before one doesn't undo it. */
  const version = useRef(0);

  const reload = useCallback(() => {
    const asked = version.current;
    setError('');
    api.groceries().then((items) => version.current === asked && setSaved(items), (e: Error) => setError(e.message));
  }, []);

  const send = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    clearTimeout(retry.current);
    while (queue.current.length) {
      try {
        const items = await api.changeGroceries(queue.current[0]);
        queue.current = queue.current.slice(1);
        offline.current = false;
        setSaved(items);
        setError('');
      } catch (e) {
        if (e instanceof Unreachable) {
          // Once is enough, however often it is tried.
          if (!offline.current) say('No connection. Your grocery list will be saved when you’re back online.');
          offline.current = true;
          retry.current = setTimeout(send, RETRY);
          break;
        }
        queue.current = [];
        say((e as Error).message);
        reload();
      }
      setWaiting(queue.current);
    }
    sending.current = false;
  }, [reload, say]);

  const change = useCallback((next: GroceryChange) => {
    version.current += 1;
    queue.current = [...queue.current, next];
    setWaiting(queue.current);
    send();
  }, [send]);

  useEffect(() => {
    reload();
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      if (queue.current.length) send();
      else reload();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', back);
    return () => {
      clearTimeout(retry.current);
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', back);
    };
  }, [reload, send]);

  const items = useMemo(() => (saved || waiting.length ? waiting.reduce(changed, saved ?? []) : null), [saved, waiting]);
  return useMemo(() => ({ items, error, reload, change }), [items, error, reload, change]);
}
