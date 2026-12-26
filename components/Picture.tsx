'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import { localPicture } from '@/lib/client/pictures';
import { pictureUrl } from '@/lib/format';

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const FIRST_WAIT = 500;
/** Each wait is this much longer than the last. With the limit, it looks for about a minute, as long as an import may take. */
const LONGER = 1.4;
const LAST_WAIT = 20_000;

type Props = Omit<ComponentProps<'img'>, 'src' | 'onError'> & { name: string; sketched?: boolean };

/** A recipe shows before its pictures are saved. Until one is, its place is kept empty, so nothing moves when it comes. */
export function Picture({ name, sketched = false, alt, ...rest }: Props) {
  const address = pictureUrl(name, sketched);
  const [missing, setMissing] = useState('');
  const waiting = missing === name;

  useEffect(() => {
    if (!waiting) return;
    let timer: ReturnType<typeof setTimeout>;
    let current = true;
    const look = (wait: number) => {
      if (!current || wait > LAST_WAIT) return;
      timer = setTimeout(() => {
        const image = new Image();
        image.onload = () => { if (current) setMissing(''); };
        image.onerror = () => look(wait * LONGER);
        image.src = address;
      }, wait);
    };
    look(FIRST_WAIT);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [waiting, address]);

  return <img {...rest} alt={alt} src={waiting ? BLANK : localPicture(name) ?? address} onError={() => setMissing(name)} />;
}
