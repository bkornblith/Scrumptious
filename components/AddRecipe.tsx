'use client';

import Link from 'next/link';
import { useState } from 'react';
import { webAddress } from '@/lib/format';
import { useAddPhotos } from './AddPhotos';
import { useLibrary } from './Library';
import { useMenu } from './useMenu';

/** The words on the add button. It is as wide for a recipe as for a grocery, so nothing moves when you switch. */
export const AddLabel = ({ children }: { children: string }) => <span className="add-label">{children}</span>;

/** Every way to add a recipe, behind one button. */
export function AddRecipe() {
  // Lives here and not in the menu, which is gone by the time the photos are read.
  const addPhotos = useAddPhotos();
  const { open, setOpen, box, button, onKeyDown } = useMenu();
  return (
    <div className="add" ref={box} onKeyDown={onKeyDown}>
      <button ref={button} className="primary" aria-expanded={open} onClick={() => setOpen(!open)}><AddLabel>Add recipe</AddLabel></button>
      {open && <div className="menu" role="group" aria-label="Add recipe"><WaysToAdd addPhotos={addPhotos} onDone={() => setOpen(false)} /></div>}
    </div>
  );
}

export function WaysToAdd({ addPhotos, onDone }: { addPhotos: (files: File[]) => void; onDone?: () => void }) {
  const { importing, importLink } = useLibrary();
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (link !== null) {
    return (
      <form
        className="add-link"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!webAddress(link)) return setError('That doesn’t look like a web address.');
          importLink(link.trim());
          onDone?.();
        }}
      >
        <div className="labelled">
          <label htmlFor="add-link">Link to the recipe</label>
          <input id="add-link" className="field" type="text" inputMode="url" enterKeyHint="go" autoComplete="off" autoCapitalize="none" autoFocus placeholder="https://" value={link} onChange={(e) => { setLink(e.target.value); setError(''); }} aria-describedby="add-link-error" />
          <span id="add-link-error" role="alert" className="error">{error}</span>
        </div>
        <button className="primary" disabled={!link.trim() || importing !== null}>Add</button>
      </form>
    );
  }
  return (
    <div className="choices">
      <button className="choice" onClick={() => setLink('')}>From a link</button>
      <label className="choice file">
        From photos
        <input
          className="hidden"
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => {
            addPhotos([...(e.target.files ?? [])]);
            e.target.value = ''; // So picking the same photos again still counts.
            onDone?.();
          }}
        />
      </label>
      <Link className="choice" href="/recipes/new">Type it in</Link>
    </div>
  );
}
