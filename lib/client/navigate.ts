import { useSyncExternalStore } from 'react';

// Every screen is already in the browser, so changing pages only changes the address. Nothing is asked of the server.

const listeners = new Set<() => void>();
let moves = 0;
let toTop = false;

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

/** Opens a page of the app. */
export function go(href: string, { replace = false } = {}) {
  toTop = true;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', href);
  moved();
}

/** Whether the page that just opened should start at its top. Going back returns to where you were instead. */
export function startsAtTop(): boolean {
  const top = toTop;
  toTop = false;
  return top;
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
