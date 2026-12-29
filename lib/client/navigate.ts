import { useSyncExternalStore } from 'react';
import { fade } from './motion';

// Every screen is already in the browser, so changing pages only changes the address. Nothing is asked of the server.

const listeners = new Set<() => void>();
let moves = 0;
let arriving: number | null = null;
/** How far down each page was when it was last left. */
const leftAt = new Map<string, number>();

const moved = () => {
  moves += 1;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  if (!listeners.size) window.addEventListener('popstate', moved);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('popstate', moved);
  };
};

/** Opens a page of the app, at its top. With `back`, it opens where you were on it. */
export function go(href: string, { replace = false, back = false } = {}) {
  fade(() => {
    leftAt.set(window.location.pathname, window.scrollY);
    arriving = (back && leftAt.get(new URL(href, window.location.href).pathname)) || 0;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', href);
    moved();
  });
}

/** How far down the page that just opened should start. Null when the browser goes back, as it finds the place itself. */
export function startsAt(): number | null {
  const at = arriving;
  arriving = null;
  return at;
}

/** Answers, later on, whether the person is still on the page they were on. */
export function staying(): () => boolean {
  const before = moves;
  return () => moves === before;
}

/** The path that is open. `first` is the one the server drew. */
export const usePath = (first: string): string => useSyncExternalStore(subscribe, () => window.location.pathname, () => first);

/** One value from the address, such as `from` in ?from=. */
export const useParam = (name: string): string | null =>
  useSyncExternalStore(subscribe, () => new URLSearchParams(window.location.search).get(name), () => null);
