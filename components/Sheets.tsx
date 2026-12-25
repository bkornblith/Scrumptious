'use client';

import { useEffect, useRef } from 'react';
import { keepOnSheets } from '@/lib/client/sheets';
import { useLibrary } from './Library';

/** In Sketchbook, a long page is a row of paper sheets rather than one endless one. This is the paper; the page lies on top. */
export function Sheets() {
  const { settings } = useLibrary();
  const layer = useRef<HTMLDivElement>(null);
  const on = settings.theme === 'sketchbook';
  useEffect(() => (on ? keepOnSheets(layer.current!) : undefined), [on]);
  return on && <div ref={layer} className="sheets" aria-hidden="true" />;
}
