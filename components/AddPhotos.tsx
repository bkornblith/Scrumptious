'use client';

import { useEffect, useState } from 'react';
import { count } from '@/lib/format';
import { useLibrary } from './Library';
import { Link } from './Link';

/** How far the reading is, and afterwards the way to the list to approve. */
export function PhotoProgress() {
  const { photos: { photos, reading, found } } = useLibrary();
  if (!photos.length) return null;
  const done = photos.filter((p) => p.state !== 'reading').length;
  return (
    <div className="importing photo-progress">
      <span className="thumbs">{photos.slice(0, 4).map((p) => <img key={p.url} src={p.url} alt="" />)}</span>
      <div>
        <div className="importing-title">{reading ? `Reading ${count(photos.length, 'photo')}` : found.length ? `${count(found.length, 'recipe')} to approve` : 'No recipes found'}</div>
        {reading ? (
          <>
            <div className="progress" role="progressbar" aria-label="Reading the photos" aria-valuenow={Math.round((done / photos.length) * 100)}>
              <div style={{ width: `${Math.max(6, (done / photos.length) * 100)}%` }} />
            </div>
            <div className="small" role="status">{done} of {photos.length} done</div>
          </>
        ) : <Link className="action" href="/photos">{found.length ? 'See them' : 'See why'}</Link>}
      </div>
    </div>
  );
}

const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;

/** Photos can be dropped anywhere on the page. */
export function DropPhotos() {
  const { addPhotos: add } = useLibrary();
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    // Moving onto something inside the page also leaves what was under the pointer before.
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      setOver([...e.dataTransfer!.items].filter((i) => i.kind === 'file').length);
    };
    const move = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth -= 1;
      if (depth <= 0) { depth = 0; setOver(null); }
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(null);
      // Dropped files come in any order, and a recipe can carry on in the next photo.
      add([...e.dataTransfer!.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })));
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', move);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', move);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [add]);
  if (over === null) return null;
  return (
    <div className="drop">
      <strong>Drop to add {over ? count(over, 'photo') : 'photos'}</strong>
      <span>A photo can hold several recipes, and a recipe can run over several photos.</span>
    </div>
  );
}
