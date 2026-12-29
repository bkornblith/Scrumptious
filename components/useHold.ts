import { useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { wantsStill } from '@/lib/client/motion';

/** Milliseconds. Nothing shows at first, so an ordinary tap never flashes red. */
const QUIET = 220;
const ONE = 800;
const PAUSE = 450;
const ALL = 1300;
const CLOSING = 180;
/** A finger that moves further than this is scrolling. */
const SLIP = 10;

type Actions = {
  /** What happens to a row while it fills, such as "delete". */
  verb: string;
  onOne: (id: string) => void;
  /** Holding on past the first row fills the others too, and then does this. Without it, a full row goes at once. */
  onAll?: () => void;
};
type Hold = { page: HTMLElement; row: HTMLElement; id: string; x: number; y: number; start: number; full: boolean; frame: number };

const rowsOf = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>('[data-hold]')];

/** Rows close up, and then they are gone. */
function close(rows: HTMLElement[], then: () => void) {
  const duration = wantsStill() ? 0 : CLOSING;
  const closing = rows.map((row) => {
    row.dataset.leaving = '';
    return row.animate([{ height: `${row.offsetHeight}px`, opacity: 1 }, { height: 0, minHeight: 0, paddingBlock: 0, opacity: 0 }], { duration, easing: 'ease-in', fill: 'forwards' });
  });
  setTimeout(() => {
    // Gone from the page before the row opens again below, or the others would move twice.
    flushSync(then);
    // A row that is still here, or comes back, looks as it did.
    for (const c of closing) c.cancel();
    for (const row of rows) delete row.dataset.leaving;
  }, duration);
}

/**
 * Press and hold a row to delete it. The hold is the safeguard: the row fills with red meanwhile, and letting go
 * early or sliding away leaves it alone. Put `hold` on the page, and data-hold with an id on each row.
 */
export function useHold(actions: Actions) {
  const latest = useRef(actions);
  useEffect(() => { latest.current = actions; });
  const [emptying, setEmptying] = useState(false);

  const { hold, listen } = useMemo(() => {
    let now: Hold | null = null;
    /** Letting go after a hold is not a tap. */
    let held = false;

    const clear = () => {
      if (!now) return;
      cancelAnimationFrame(now.frame);
      for (const row of rowsOf(now.page)) {
        row.style.removeProperty('--held');
        delete row.dataset.holding;
      }
      now = null;
      setEmptying(false);
    };
    const fill = (row: HTMLElement, part: number) => row.style.setProperty('--held', String(Math.max(0, Math.min(1, part))));
    const takeOne = ({ row, id }: Hold) => {
      clear();
      close([row], () => latest.current.onOne(id));
    };

    const step = (time: number) => {
      if (!now) return;
      const { page, row } = now;
      if (!row.isConnected) return clear();
      now.frame = requestAnimationFrame(step);
      const t = time - now.start - QUIET;
      if (t < 0) return;
      held = true;
      const { verb, onAll } = latest.current;
      fill(row, t / ONE);
      if (t < ONE) {
        row.dataset.holding = `Keep holding to ${verb}`;
        return;
      }
      if (!onAll) return takeOne(now);

      const rows = rowsOf(page);
      if (!now.full) {
        now.full = true;
        row.dataset.holding = `Let go to ${verb}`;
        setEmptying(rows.length > 1);
      }
      if (rows.length === 1) return;
      const part = (t - ONE - PAUSE) / ALL;
      if (part <= 0) return;
      row.dataset.holding = 'Keep holding to empty';
      // The red spreads from the held row to the ones furthest away.
      const at = rows.indexOf(row);
      const furthest = Math.max(at, rows.length - 1 - at);
      rows.forEach((r, n) => { if (n !== at) fill(r, part * 2 - Math.abs(n - at) / furthest); });
      if (part < 1) return;
      clear();
      close([...rows, ...page.querySelectorAll<HTMLElement>('.aisle')], () => latest.current.onAll?.());
    };

    const move = (e: globalThis.PointerEvent) => {
      if (now && Math.hypot(e.clientX - now.x, e.clientY - now.y) > SLIP) clear();
    };
    const up = () => {
      if (now?.full) takeOne(now);
      else clear();
    };
    return {
      hold: {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          held = false;
          if (now) return clear(); // A second finger means something else.
          const row = (e.target as Element).closest<HTMLElement>('[data-hold]:not([data-leaving])');
          if (!row || e.button !== 0 || e.ctrlKey) return;
          now = { page: e.currentTarget, row, id: row.dataset.hold!, x: e.clientX, y: e.clientY, start: performance.now(), full: false, frame: requestAnimationFrame(step) };
        },
        onClickCapture: (e: MouseEvent) => {
          // A key press has no detail, and is always meant.
          if (held && e.detail) {
            e.preventDefault();
            e.stopPropagation();
          }
          held = false;
        },
        // Phones would open a link's menu, and computers would drag the link.
        onContextMenu: (e: MouseEvent) => { if (now) e.preventDefault(); },
        onDragStart: (e: MouseEvent) => { if (now) e.preventDefault(); },
      },
      listen: () => {
        const stops = ['pointercancel', 'blur', 'scroll'];
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        for (const name of stops) window.addEventListener(name, clear);
        document.addEventListener('visibilitychange', clear);
        return () => {
          clear();
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          for (const name of stops) window.removeEventListener(name, clear);
          document.removeEventListener('visibilitychange', clear);
        };
      },
    };
  }, []);
  useEffect(listen, [listen]);

  return { hold, emptying };
}
