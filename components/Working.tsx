'use client';

import { useLibrary } from './Library';
import { Link } from './Link';

const AROUND = 2 * Math.PI * 9;

/** Shows on every other page that a recipe is being added, and leads to the list, which says more. */
export function Working() {
  const { importing, photos: { photos, reading } } = useLibrary();
  if (!importing && !reading) return null;
  const done = importing ? importing.fraction : photos.filter((p) => p.state !== 'reading').length / photos.length;
  const words = importing ? `Adding from ${importing.host}` : 'Reading photos';
  return (
    <Link className="action working" href="/" aria-label={`${words}, see how far it is`}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" fill="none" strokeWidth="3">
        <circle cx="11" cy="11" r="9" stroke="var(--line)" />
        <circle cx="11" cy="11" r="9" stroke="currentColor" strokeDasharray={AROUND} strokeDashoffset={AROUND * (1 - Math.max(0.08, done))} transform="rotate(-90 11 11)" />
      </svg>
      <span className="working-words">{words}</span>
    </Link>
  );
}
