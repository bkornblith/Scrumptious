import { useLayoutEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';

// How things move. What replaces the screen fades over, what changes places glides there, and what you touch stays put.

const GLIDE = { duration: 200, easing: 'cubic-bezier(.2, 0, 0, 1)' };
const APPEAR = { duration: 160, easing: 'ease-out' };

export const wantsStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let fading = false;
let showing: ViewTransition | null = null;

/** Browsers show a picture of the page while it fades, so a quick tap lands on nothing. It ends the fade, and goes where it was meant. */
function tapThrough() {
  document.addEventListener('pointerdown', () => showing?.skipTransition(), true);
  document.addEventListener('click', async ({ target, clientX, clientY }) => {
    if (target !== document.documentElement) return;
    await showing?.finished;
    const meant = document.elementFromPoint(clientX, clientY);
    if (!(meant instanceof HTMLElement) || meant === target) return;
    meant.focus({ preventScroll: true });
    meant.click();
  });
}
let listening = false;

/**
 * Makes a change that replaces much of the screen, such as opening a page. The old screen fades into the new one, and
 * what is the same on both stays as it is. `after` runs before the new one shows, when everything on it has its place.
 */
export function fade(change: () => void, after?: () => void): void {
  scrolling?.stop();
  // A fade within a fade is one fade.
  if (fading || !document.startViewTransition || document.hidden || wantsStill()) {
    change();
    if (after) requestAnimationFrame(after);
    return;
  }
  if (!listening) tapThrough();
  listening = true;
  const now = document.startViewTransition(async () => {
    fading = true;
    try {
      flushSync(change);
    } finally {
      fading = false;
    }
    if (!after) return;
    await null; // Sketchbook lays the page out on its sheets first (see sheets.ts).
    after();
  });
  showing = now;
  now.finished.finally(() => { if (showing === now) showing = null; }).catch(() => {});
  // The next one may start before this one is over. The change itself is always made.
  now.ready.catch(() => {});
}

/** Makes a change, and keeps this element where it is on the screen, whatever opens or closes above it. */
export function keepInPlace(element: Element | null | undefined, change: () => void): void {
  if (!element) return change();
  const { top } = element.getBoundingClientRect();
  flushSync(change);
  window.scrollBy({ top: element.getBoundingClientRect().top - top, behavior: 'instant' });
}

let scrolling: { to: number; stop: () => void } | null = null;

/** How far from the top of the screen something is, or will be once the page lies still. */
export const seenFrom = (element: Element): number =>
  element.getBoundingClientRect().top + (scrolling ? window.scrollY - scrolling.to : 0);

/**
 * Scrolls until the element is `place` pixels from the top of the screen. Browsers' own smooth scrolling is over in a
 * tenth of a second for short ways, which looks like a jump. This starts and stops softly, and gives way to a hand on the page.
 */
export function scrollGently(element: Element, place: number): void {
  scrolling?.stop();
  const from = window.scrollY;
  const { scrollHeight, clientHeight } = document.documentElement;
  const to = Math.max(0, Math.min(scrollHeight - clientHeight, from + element.getBoundingClientRect().top - place));
  const way = Math.abs(to - from);
  const move = (top: number) => window.scrollTo({ top, behavior: 'instant' });
  if (way < 1) return;
  if (wantsStill()) return move(to);

  const duration = Math.min(700, 380 + way * 0.6);
  const hands = new AbortController();
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    hands.abort();
    scrolling = null;
  };
  for (const name of ['wheel', 'touchmove', 'keydown', 'popstate']) window.addEventListener(name, stop, { passive: true, signal: hands.signal });
  scrolling = { to, stop };
  let start = 0;
  let at = from;
  const step = (time: number) => {
    // Something else moved the page, such as its scroll bar.
    if (Math.abs(window.scrollY - at) > 1) return stop();
    start ||= time;
    const part = Math.min(1, (time - start) / duration);
    move(from + (to - from) * (part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2));
    at = window.scrollY;
    if (part < 1) frame = requestAnimationFrame(step);
    else stop();
  };
  frame = requestAnimationFrame(step);
}

const gliding = new Map<HTMLElement, Animation>();

/** Measures the page as it is when nothing is on its way to its place. */
export function asIfStill<T>(measure: () => T): T {
  const moving = [...gliding.keys()];
  for (const el of moving) el.style.setProperty('transform', 'none', 'important');
  try {
    return measure();
  } finally {
    for (const el of moving) el.style.removeProperty('transform');
  }
}

type Tops = Map<HTMLElement, number>;
const partsOf = (root: HTMLElement, parts?: string) => (parts ? [...root.querySelectorAll<HTMLElement>(parts)] : [root]);
/** Where things are seen: one that is being dragged, or still gliding, isn't at its own place. */
const seenAt = (el: HTMLElement) => {
  const { transform } = getComputedStyle(el);
  return el.offsetTop + (transform === 'none' ? 0 : new DOMMatrix(transform).m42);
};

function glideFrom(before: Tops, root: HTMLElement, parts?: string) {
  for (const el of partsOf(root, parts)) {
    const was = before.get(el);
    if (was === undefined) {
      if (before.size) el.animate({ opacity: [0, 1] }, APPEAR);
      continue;
    }
    gliding.get(el)?.cancel();
    const by = was - el.offsetTop;
    if (Math.abs(by) < 2) continue;
    const glide = el.animate({ transform: [`translateY(${by}px)`, 'none'] }, GLIDE);
    gliding.set(el, glide);
    const over = () => { if (gliding.get(el) === glide) gliding.delete(el); };
    glide.onfinish = over;
    glide.oncancel = over;
  }
}

/**
 * Things in a list glide to their new places when something is added, removed or moved, and new ones fade in.
 * `parts` finds them in `root`, and without it `root` moves as one. `order` is what is in the list: other changes,
 * such as words that need another line, don't glide.
 */
export function useGlide(root: RefObject<HTMLElement | null>, parts?: string, order?: string): void {
  const last = useRef(order);
  // While React works out what changes, the page still shows how it was.
  const from = root.current && (order === undefined || order !== last.current) && !wantsStill() ? root.current : null;
  const before: Tops | null = from && new Map(partsOf(from, parts).map((el) => [el, seenAt(el)]));
  useLayoutEffect(() => {
    last.current = order;
    // Once Sketchbook has it on its sheets, and still before it shows.
    if (before && from) queueMicrotask(() => { if (from.isConnected) glideFrom(before, from, parts); });
  });
}
