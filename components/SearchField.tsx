'use client';

import { useRef, type ClipboardEvent } from 'react';
import { labelOf, type Filter, type Guess } from '@/lib/filter';

const KINDS = { category: 'Category', source: 'Source', time: 'Time' };

/** The search field. Filters sit in it as tags, and it finishes a filter you start to type. Enter, Tab or a tap takes it. */
export function SearchField({ value, onChange, onPaste, disabled, tags, guess, onTake, onDrop }: {
  value: string;
  onChange: (value: string) => void;
  onPaste: (e: ClipboardEvent<HTMLInputElement>) => void;
  disabled: boolean;
  tags: Filter[];
  guess: Guess | null;
  onTake: (guess: Guess) => void;
  onDrop: (filter: Filter) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="field search">
      {tags.map((f) => (
        <button
          key={`${f.kind} ${f.value}`}
          type="button"
          className="tag"
          aria-label={`Remove filter ${labelOf(f)}`}
          onClick={(e) => {
            onDrop(f);
            // The tag is gone, so a keyboard needs a new place. A tap doesn't, and would bring up a phone's keyboard.
            if (e.detail === 0) input.current?.focus();
          }}
        >
          <span>{labelOf(f)}</span>
          <svg aria-hidden="true" width="9" height="9" viewBox="0 0 9 9" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1 1l7 7M8 1L1 8" /></svg>
        </button>
      ))}
      <div className="typing">
        {/* As wide as what is typed, so the rest of the word follows it. */}
        <span className="typed" aria-hidden="true">{value}</span>
        <input
          ref={input}
          id="find"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          placeholder={tags.length ? 'Narrow further' : 'Search or filter by category, source or time'}
          aria-describedby="find-guess"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onPaste={onPaste}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (guess && (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey))) {
              e.preventDefault();
              onTake(guess);
            } else if (e.key === 'Backspace' && !value && tags.length) {
              onDrop(tags[tags.length - 1]);
            }
          }}
        />
        {guess && !disabled && (
          <button type="button" className="guess" tabIndex={-1} aria-label={`Filter by ${labelOf(guess.filter)}`} onMouseDown={(e) => e.preventDefault()} onClick={() => onTake(guess)}>
            <span>{guess.rest}</span>
            <span className="guess-kind">{KINDS[guess.filter.kind]}</span>
          </button>
        )}
      </div>
      <span id="find-guess" className="hidden" role="status">{guess && `Press Enter to filter by ${KINDS[guess.filter.kind].toLowerCase()}: ${labelOf(guess.filter)}`}</span>
    </div>
  );
}
