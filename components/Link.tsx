'use client';

import type { AnchorHTMLAttributes } from 'react';
import { go } from '@/lib/client/navigate';

/** A link to a page of the app, which opens at once. Opening it in a new tab still works. */
export function Link({ href, back, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; /** Returns to where you were on that page. */ back?: boolean }) {
  return (
    <a
      {...rest}
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(href, { back });
      }}
    />
  );
}
