'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { RecipeTable as Table } from '@/lib/table';

type Props = {
  table: Table;
  /** As shown, in the order of the recipe. */
  ingredients: { amount: string; name: string; section?: string }[];
  /** Where a step stands while cooking, or empty. */
  stateOf: (step: number) => string;
  hasTip: (step: number) => boolean;
  /** A step written out in full. */
  step: (step: number, close: () => void) => ReactNode;
};

/** A box holds a few words. Tapping it opens the whole step, which is where it is timed and ticked off. */
export function RecipeTable({ table, ingredients, stateOf, hasTip, step }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open !== null) dialog.current?.showModal();
  }, [open]);
  const close = () => dialog.current?.close();

  const box = (index: number, label: string) => (
    <button aria-haspopup="dialog" aria-label={`Step ${index + 1}: ${label}${stateOf(index) === 'done' ? ', done' : ''}`} onClick={() => setOpen(index)}>
      <span className="step-no">{stateOf(index) === 'done' ? '✓' : index + 1}</span>
      {label}
      {hasTip(index) && <span className="note-label"> Tip</span>}
    </button>
  );
  let section: string | undefined;

  return (
    <>
      {/* Reachable by keyboard, so it can be scrolled with the arrow keys. */}
      <div className="table-scroll" role="group" aria-label="Recipe table" tabIndex={0}>
        <table className="recipe-table">
          <tbody>
            {table.before.map((b, i) => (
              <tr key={`before ${i}`}>
                <td className={`work before ${stateOf(b.step)}`} colSpan={table.columns + 1}>{box(b.step, b.label)}</td>
              </tr>
            ))}
            {table.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => {
                  if (cell.kind === 'gap') return <td key={c} className="gap" rowSpan={cell.rows} colSpan={cell.columns} />;
                  if (cell.kind === 'work') return <td key={c} className={`work ${stateOf(cell.step)}`} rowSpan={cell.rows}>{box(cell.step, cell.label)}</td>;
                  const i = ingredients[cell.ingredient];
                  const heading = i.section !== section && i.section;
                  section = i.section;
                  return (
                    <th key={c} scope="row">
                      {heading && <span className="section">{heading}</span>}
                      {i.amount && <span className="amount">{i.amount} </span>}{i.name}
                    </th>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dialog
        ref={dialog}
        className="step-dialog"
        aria-label={open === null ? undefined : `Step ${open + 1}`}
        onClose={() => setOpen(null)}
        // Only the dark area around it is the dialog itself.
        onClick={(e) => e.target === e.currentTarget && close()}
      >
        {open !== null && (
          <div>
            {step(open, close)}
            <div className="step-dialog-foot"><button className="action" onClick={close}>Close</button></div>
          </div>
        )}
      </dialog>
    </>
  );
}
