/** Something that is never cut in two, such as a step or an ingredient, in pixels from the top of the page. */
export type Piece = { top: number; bottom: number };

/** Sheets start every `pitch` pixels, and words keep clear of their torn edges. */
export type SheetSize = { pitch: number; height: number; head: number; foot: number };

/** This much on a last sheet would look lost, so the sheet before it grows instead: seven lines. */
const FEW = 224;

/**
 * Finds where each piece goes when a long page is cut into sheets.
 * A flow is a column of pieces, from top to bottom. The answer is how much further down
 * each piece starts than right after the one before it, and how many sheets that takes.
 */
export function placeOnSheets(flows: Piece[][], size: SheetSize): { gaps: number[][]; sheets: number } {
  const place = (last: number) => {
    let bottom = 0;
    const gaps = flows.map((pieces) => {
      let moved = 0;
      return pieces.map((piece) => {
        const top = piece.top + moved;
        const end = piece.bottom + moved;
        const sheet = Math.min(last, Math.floor(top / size.pitch));
        const fits = sheet === last || end <= sheet * size.pitch + size.height - size.foot;
        const on = fits ? sheet : sheet + 1;
        const gap = on === 0 ? 0 : Math.max(0, on * size.pitch + size.head - top);
        moved += gap;
        bottom = Math.max(bottom, end + gap);
        return gap;
      });
    });
    return { gaps, bottom, sheets: Math.min(last, Math.floor(bottom / size.pitch)) + 1 };
  };
  const placed = place(Infinity);
  const over = placed.bottom - (placed.sheets - 1) * size.pitch - size.head;
  return placed.sheets > 1 && over <= FEW ? place(placed.sheets - 2) : placed;
}
