import { asIfStill } from './motion';
import { placeOnSheets, type Piece } from '../sheets';

/** Lines are 32px everywhere on paper, and sheets keep to them. */
const LINE = 32;
/** As tall as it is wide, for paper. */
const PAPER = 11 / 8.5;

const HEADINGS = '.part > h2, .ingredients-bar, .ingredient-section, .together-label, .note-label, .groceries h2, .settings legend';
const PIECES = `${HEADINGS}, .main-picture, .ingredient, .step, .notes p, .row:not(.headings), .grocery, .settings label, .user, .settings-section .panel`;
/** Lists look odd with one line left alone, under a heading or at the top of a sheet. */
const LINES = '.ingredient, .grocery';

/** What moves to the next sheet together: a heading with what it is about, or things side by side. */
type Group = Piece & { members: HTMLElement[] };

/** Splits the page into sheets of paper, drawn in `layer`. Runs again whenever something on the page changes size. */
export function keepOnSheets(layer: HTMLElement): () => void {
  let page: HTMLElement | null = null;
  let moved = new Map<HTMLElement, number>();
  let watched = new Set<Element>();

  const undo = () => {
    for (const el of moved.keys()) el.style.marginTop = '';
    moved = new Map();
    if (page) {
      page.style.minHeight = '';
      delete page.dataset.sheets;
    }
    layer.replaceChildren();
  };

  const layOut = () => asIfStill(place);
  const place = () => {
    const now = document.querySelector<HTMLElement>('.page');
    if (now !== page) {
      undo();
      page = now;
    }
    if (!page) return;
    // While you type in a recipe, a line that jumps to another sheet would be in the way.
    const pieces = page.querySelector('.editor') ? [] : piecesOf(page);
    watch([...pieces, ...page.querySelectorAll(':scope > :not(.columns, .groceries, .settings-columns), .groceries > :not(section)')]);
    if (!pieces.length) return undo();

    const phone = window.innerWidth < 820;
    const between = phone ? 14 : 18;
    const head = phone ? LINE : 2 * LINE;
    const foot = 48;
    const screen = layer.offsetHeight;
    const flows = flowsOf(page, pieces, moved);
    const tallest = Math.max(...flows.flat().map((g) => g.bottom - g.top)) + head + foot;
    const wanted = Math.max(screen, phone ? 0 : page.offsetWidth * PAPER);
    // Something longer than a sheet gets longer sheets, as it can't be cut.
    const pitch = Math.max(Math.floor((wanted + between) / LINE), Math.ceil((tallest + between) / LINE)) * LINE;
    const { gaps, sheets } = placeOnSheets(flows, { pitch, height: pitch - between, head, foot });
    if (sheets === 1) return undo();

    const next = new Map<HTMLElement, number>();
    flows.forEach((groups, f) => groups.forEach((group, g) => {
      if (gaps[f][g]) for (const el of group.members) next.set(el, gaps[f][g]);
    }));
    for (const el of moved.keys()) if (!next.has(el)) el.style.marginTop = '';
    for (const [el, gap] of next) {
      if (moved.get(el) === gap) continue;
      el.style.marginTop = '';
      el.style.marginTop = `${parseFloat(getComputedStyle(el).marginTop) + gap}px`;
    }
    moved = next;

    const lastTop = (sheets - 1) * pitch;
    page.style.minHeight = `${lastTop + screen}px`;
    const height = page.offsetHeight;
    page.dataset.sheets = '';
    layer.style.translate = `${page.offsetLeft}px ${page.offsetTop}px`;
    layer.style.width = `${page.offsetWidth}px`;
    while (layer.childElementCount > sheets) layer.lastElementChild!.remove();
    while (layer.childElementCount < sheets) layer.append(newSheet());
    [...layer.children].forEach((sheet, n) => {
      (sheet as HTMLElement).style.top = `${n * pitch}px`;
      (sheet as HTMLElement).style.height = `${n === sheets - 1 ? height - lastTop : pitch - between}px`;
    });
  };

  const sizes = new ResizeObserver(layOut);
  const watch = (elements: Element[]) => {
    const next = new Set(elements);
    for (const el of watched) if (!next.has(el)) sizes.unobserve(el);
    for (const el of next) if (!watched.has(el)) sizes.observe(el);
    watched = next;
  };
  const changes = new MutationObserver((all) => {
    if (all.some((m) => !layer.contains(m.target))) layOut();
  });
  changes.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', layOut);
  layOut();
  return () => {
    sizes.disconnect();
    changes.disconnect();
    window.removeEventListener('resize', layOut);
    undo();
  };
}

function newSheet(): HTMLElement {
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.innerHTML = '<div class="sheet-shadow"><div class="sheet-cut"><div class="sheet-paper"></div></div></div>';
  return sheet;
}

const isAbove = (a: Element, b: Element) => a.getBoundingClientRect().bottom <= b.getBoundingClientRect().top;

function piecesOf(page: HTMLElement): HTMLElement[] {
  // Steps side by side stay side by side, so they move as one.
  const beside = [...page.querySelectorAll<HTMLElement>('.lanes')].filter((l) => l.children.length > 1 && !isAbove(l.children[0], l.children[1]));
  const pieces = new Set<HTMLElement>();
  for (const el of page.querySelectorAll<HTMLElement>(PIECES)) {
    const piece = beside.find((l) => l.contains(el)) ?? el;
    if (piece.offsetHeight) pieces.add(piece);
  }
  return [...pieces];
}

/** Where everything would be on one endless sheet, a list for each column. */
function flowsOf(page: HTMLElement, pieces: HTMLElement[], moved: Map<HTMLElement, number>): Group[][] {
  const parts = [...page.querySelectorAll('.columns > .part')];
  const columns = parts.length === 2 && !isAbove(parts[0], parts[1])
    ? parts.map((part) => pieces.filter((el) => part.contains(el)))
    : [pieces];
  const start = page.getBoundingClientRect().top;
  return columns.map((column) => {
    const groups: Group[] = [];
    let sum = 0;
    let rowTop = NaN;
    let open = false;
    let alone = false;
    column.forEach((el, i) => {
      const box = el.getBoundingClientRect();
      const sameRow = Math.abs(box.top - rowTop) < 1;
      if (!sameRow) sum += moved.get(el) ?? 0;
      rowTop = box.top;
      const top = box.top - start - sum;
      const bottom = box.bottom - start - sum;
      const group = groups.at(-1);
      const line = el.matches(LINES);
      const lastLine = line && !!column[i - 1]?.matches(LINES) && !column[i + 1]?.matches(LINES);
      if (group && (open || sameRow || (alone && line) || lastLine)) {
        group.bottom = Math.max(group.bottom, bottom);
        if (sameRow && Math.abs(group.top - top) < 1) group.members.push(el);
        alone = open && line;
      } else {
        groups.push({ top, bottom, members: [el] });
        alone = false;
      }
      open = el.matches(HEADINGS);
    });
    return groups;
  });
}
