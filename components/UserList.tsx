'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { api } from '@/lib/client/api';
import { APP_NAME } from '@/lib/format';
import type { UserSummary } from '@/lib/types';
import { BackLink } from './BackLink';
import { ConfirmButton } from './ConfirmButton';

const recipes = (n: number) => `${n} ${n === 1 ? 'recipe' : 'recipes'}`;

export function UserList() {
  const [users, setUsers] = useState<UserSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    document.title = `Users · ${APP_NAME}`;
    api.users().then(setUsers, (e: Error) => setError(e.message));
  }, []);

  return (
    <main className="page">
      <div className="bar"><BackLink /></div>
      <h1 className="settings-title">Users</h1>
      {error && <p role="alert" className="error">{error}</p>}
      {!users && !error && <p className="blank">Loading</p>}
      {users && (
        <>
          <AddUser onAdded={(user) => setUsers((all) => [...(all ?? []), user])} />
          <div className="panel users" role="list">
            {users.map((user) => (
              <UserRow key={user.id} user={user} onRemoved={() => setUsers((all) => all && all.filter((u) => u.id !== user.id))} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}

function AddUser({ onAdded }: { onAdded: (user: UserSummary) => void }) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      onAdded(await api.addUser(name, password));
      setName('');
      setPassword('');
    } catch (problem) {
      setError((problem as Error).message);
    }
    setBusy(false);
  };

  return (
    <form className="panel" onSubmit={submit} aria-labelledby="add-user">
      <h2 id="add-user">Add a user</h2>
      <div className="fields">
        <div className="labelled grow">
          <label htmlFor="name">Username</label>
          <input id="name" className="field" autoComplete="off" autoCapitalize="none" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="labelled grow">
          <label htmlFor="password">Password</label>
          <PasswordToShare id="password" value={password} onChange={setPassword} />
        </div>
        <button className="primary" disabled={busy || !name.trim() || !password}>Add user</button>
      </div>
      <span role="alert" className="error">{error}</span>
      <span className="small">Passwords need at least 8 characters. Pass it on to them; they can change it in Settings.</span>
    </form>
  );
}

/** Shown as it is typed, since the admin has to tell someone what it is. */
function PasswordToShare({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return <input id={id} className="field" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />;
}

function UserRow({ user, onRemoved }: { user: UserSummary; onRemoved: () => void }) {
  const [password, setPassword] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'saved'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('busy');
    setError('');
    try {
      await api.setPassword(user.id, password ?? '');
      setPassword(null);
      setState('saved');
    } catch (problem) {
      setError((problem as Error).message);
      setState('idle');
    }
  };

  return (
    <div className="user" role="listitem" aria-label={user.name}>
      <div className="user-line">
        <span>{user.name}<span className="small">{user.admin ? `Admin, ${recipes(user.recipes)}` : recipes(user.recipes)}</span></span>
        {state === 'saved' && <span role="status" className="muted">Password set</span>}
        {!user.admin && (
          <>
            {password === null && <button type="button" className="action" onClick={() => { setPassword(''); setState('idle'); }}>Set password</button>}
            <ConfirmButton
              label="Delete"
              question={user.recipes ? `Delete ${user.name} and their ${recipes(user.recipes)}?` : `Delete ${user.name}?`}
              confirm="Delete"
              className="danger"
              onConfirm={async () => { await api.removeUser(user.id); onRemoved(); }}
            />
          </>
        )}
      </div>
      {password !== null && (
        <form onSubmit={submit}>
          <div className="fields">
            <div className="labelled grow">
              <label htmlFor={`password-${user.id}`}>New password for {user.name}</label>
              <PasswordToShare id={`password-${user.id}`} value={password} onChange={setPassword} />
            </div>
            <button className="primary" disabled={state === 'busy' || !password}>Save password</button>
            <button type="button" className="quiet" onClick={() => { setPassword(null); setError(''); }}>Cancel</button>
          </div>
          <span role="alert" className="error">{error}</span>
        </form>
      )}
    </div>
  );
}
