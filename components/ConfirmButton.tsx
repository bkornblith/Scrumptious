'use client';

import { useState } from 'react';

type Props = {
  label: string;
  /** What screen readers say instead of the label, where several look alike. */
  name?: string;
  question: string;
  confirm: string;
  className: string;
  onConfirm: () => Promise<void> | void;
};

/** A button for something that can't be taken back: it asks once, in place. */
export function ConfirmButton({ label, name, question, confirm, className, onConfirm }: Props) {
  const [state, setState] = useState<'idle' | 'asking' | 'busy'>('idle');
  const [error, setError] = useState('');

  if (state === 'idle') {
    return (
      <span className="confirm">
        {error && <span role="alert" className="error">{error}</span>}
        <button type="button" className={className} aria-label={name} onClick={() => setState('asking')}>{label}</button>
      </span>
    );
  }
  return (
    <span className="confirm" role="group" aria-label={question}>
      <span>{question}</span>
      <button
        type="button"
        className={className}
        disabled={state === 'busy'}
        onClick={async () => {
          setState('busy');
          setError('');
          try {
            await onConfirm();
          } catch (e) {
            setError((e as Error).message);
          }
          setState('idle');
        }}
      >
        {confirm}
      </button>
      <button type="button" className="quiet" autoFocus disabled={state === 'busy'} onClick={() => setState('idle')}>Cancel</button>
    </span>
  );
}
