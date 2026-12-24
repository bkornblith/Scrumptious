'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { api } from '@/lib/client/api';

/** Who is signed in, and what they can do about it. */
export function Account({ name, admin }: { name: string; admin: boolean }) {
  const [error, setError] = useState('');
  const signOut = () =>
    api.signOut().then(
      () => window.location.assign('/login'), // A full load, so nothing of theirs stays in memory.
      (e: Error) => setError(e.message),
    );
  return (
    <>
      <section className="panel" aria-label="Account">
        <div className="account">
          <span>Signed in as <strong>{name}</strong></span>
          <span className="bar-actions">
            {admin && <Link className="action" href="/users">Manage users</Link>}
            <button type="button" className="action" onClick={signOut}>Sign out</button>
          </span>
        </div>
        <span role="alert" className="error">{error}</span>
      </section>
      {admin ? null : <ChangePassword name={name} />}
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
