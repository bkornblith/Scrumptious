import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

type Drag = { from: number; to: number; by: number };
const EDGE = 90; // This close to the top or bottom of the window, the page scrolls along.

/**
 * Puts a list in order by dragging a handle, or with the arrow keys on it.
 * Nothing changes places until it is let go: a line shows where it will land.
 */
export function useSort(move: (from: number, to: number) => void) {
  const list = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  // Holding a finger still selects the text nearby on a phone. Only stopping the touch itself
  // prevents that, and React can't, because it listens for touches passively.
  useEffect(() => {
    const hold = (e: TouchEvent) => {
      const handle = (e.target as Element).closest('.handle');
      if (handle && list.current?.contains(handle) && e.cancelable) e.preventDefault();
    };
    document.addEventListener('touchstart', hold, { passive: false });
    return () => document.removeEventListener('touchstart', hold);
  }, []);
  const rows = () => [...(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])];

  const start = (from: number, e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    stop.current?.();
    if (!getSelection()?.isCollapsed) getSelection()?.removeAllRanges();
    document.documentElement.classList.add('sorting');
    const began = e.clientY + scrollY;
    let y = e.clientY;
    let to = from;
    const update = () => {
      const middles = rows().filter((_, i) => i !== from).map((r) => { const { top, height } = r.getBoundingClientRect(); return top + height / 2; });
      to = middles.filter((m) => m < y).length;
      setDrag({ from, to, by: y + scrollY - began });
    };
    const follow = (next: globalThis.PointerEvent) => { y = next.clientY; update(); };
    const scroll = setInterval(() => {
      const by = y < EDGE ? -10 : y > innerHeight - EDGE ? 10 : 0;
      if (by) { scrollBy(0, by); update(); }
    }, 16);
    const end = () => {
      clearInterval(scroll);
      document.documentElement.classList.remove('sorting');
      window.removeEventListener('pointermove', follow);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', end);
      stop.current = null;
      setDrag(null);
    };
    const drop = () => { end(); if (to !== from) move(from, to); };
    window.addEventListener('pointermove', follow);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', end);
    stop.current = end;
    update();
  };

  const step = (from: number, e: KeyboardEvent<HTMLButtonElement>) => {
    const to = from + (e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0);
    if (to === from) return;
    e.preventDefault();
    if (to < 0 || to >= rows().length) return;
    move(from, to);
    // Moving a row can take the focus off its handle.
    requestAnimationFrame(() => rows()[to]?.querySelector<HTMLElement>('.handle')?.focus());
  };

  return {
    list,
    /** For the row itself. */
    row: (at: number) => {
      if (!drag) return { 'data-row': at };
      if (at === drag.from) return { 'data-row': at, 'data-sort': 'moving', style: { transform: `translateY(${drag.by}px)` } };
      const place = at - (at > drag.from ? 1 : 0); // Where it is among the others.
      const last = rows().length - 2;
      const mark = drag.to === drag.from ? undefined : place === drag.to ? 'before' : place === last && drag.to > last ? 'after' : undefined;
      return { 'data-row': at, 'data-sort': mark };
    },
    /** For the button that drags it. */
    handle: (at: number) => ({
      onPointerDown: (e: PointerEvent) => start(at, e),
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => step(at, e),
    }),
  };
}

/** The list with one item taken out and put in at another place. */
export function moved<T>(list: T[], from: number, to: number): T[] {
  const rest = list.filter((_, i) => i !== from);
  return [...rest.slice(0, to), list[from], ...rest.slice(to)];
}
