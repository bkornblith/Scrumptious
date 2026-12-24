'use client';

import { useEffect, useRef, useState } from 'react';

export type Choice = { value: string; label: string; count: number };

const MANY = 8; // More choices than this get a field to find one.

/** A button that opens a list of choices to filter by. */
export function FilterMenu({ label, choices, picked, onPick }: { label: string; choices: Choice[]; picked: string[]; onPick: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  const first = choices.find((c) => c.value === picked[0])?.label;
  const wanted = find.trim().toLowerCase();
  const shown = choices.filter((c) => c.label.toLowerCase().includes(wanted));

  return (
    <div
      className="filter"
      ref={box}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        className={picked.length ? 'filter-button on' : 'filter-button'}
        aria-expanded={open}
        aria-label={first ? `${label}: ${picked.length > 1 ? `${picked.length} picked` : first}` : label}
        onClick={() => {
          setOpen(!open);
          setFind('');
        }}
      >
        <span>{first ? first + (picked.length > 1 ? ` +${picked.length - 1}` : '') : label}</span>
        <svg aria-hidden="true" width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 1l4 4 4-4" /></svg>
      </button>
      {open && (
        <div className="menu" role="group" aria-label={label}>
          {choices.length > MANY && (
            <input className="field" type="text" autoComplete="off" aria-label={`Find a ${label.toLowerCase()}`} placeholder={`Find a ${label.toLowerCase()}`} value={find} onChange={(e) => setFind(e.target.value)} />
          )}
          <div className="choices">
            {shown.map((c) => (
              <button key={c.value} className="choice" aria-pressed={picked.includes(c.value)} onClick={() => onPick(c.value)}>
                <span className="tick">
                  <svg aria-hidden="true" width="10" height="8" viewBox="0 0 10 8" fill="none" stroke="#fff" strokeWidth="1.8"><path d="M1 4l3 3 5-6" /></svg>
                </span>
                <span className="choice-label">{c.label}</span>
                <span className="small">{c.count}</span>
              </button>
            ))}
            {shown.length === 0 && <div className="choice muted">Nothing by that name.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
