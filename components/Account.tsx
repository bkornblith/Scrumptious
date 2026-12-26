'use client';

import { useState, type FormEvent } from 'react';
import { api } from '@/lib/client/api';
import { forgetEverything } from '@/lib/client/device';
import { store } from '@/lib/client/store';
import { useLibrary } from './Library';

/** Who is signed in, and what they can do about it. */
export function Account() {
  const { me } = useLibrary();
  const [error, setError] = useState('');
  const signOut = async () => {
    setError('');
    try {
      if (!(await store.finish())) throw new Error('Some changes aren’t saved yet. Try again when you’re back online.');
      await api.signOut();
      await forgetEverything();
      window.location.assign('/login'); // A full load, so nothing of theirs stays in memory.
    } catch (e) {
      setError((e as Error).message);
    }
  };
  if (!me) return null;
  return (
    <>
      <section className="panel" aria-label="Account">
        <div className="account">
          <span>Signed in as <strong>{me.name}</strong></span>
          <button type="button" className="action" onClick={signOut}>Sign out</button>
        </div>
        <span role="alert" className="error">{error}</span>
      </section>
      {me.admin ? null : <ChangePassword name={me.name} />}
    </>
  );
}

function ChangePassword({ name }: { name: string }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'changed'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('busy');
    setError('');
    try {
      await api.changePassword(current, next);
      setCurrent('');
      setNext('');
      setState('changed');
    } catch (problem) {
      setError((problem as Error).message);
      setState('idle');
    }
  };

  return (
    <form className="panel" onSubmit={submit} aria-labelledby="change-password">
      <h2 id="change-password">Change password</h2>
      {/* Tells password managers whose password this is. */}
      <input className="hidden" name="username" autoComplete="username" value={name} readOnly tabIndex={-1} aria-hidden="true" />
      <div className="fields">
        <div className="labelled grow">
          <label htmlFor="current">Current password</label>
          <input id="current" className="field" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div className="labelled grow">
          <label htmlFor="next">New password</label>
          <input id="next" className="field" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </div>
        <button className="primary" disabled={state === 'busy' || !current || !next}>Change password</button>
      </div>
      <span role="alert" className="error">{error}</span>
      {state === 'changed' && <span role="status" className="small">Password changed. Your other devices are signed out.</span>}
    </form>
  );
}
