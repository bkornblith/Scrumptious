'use client';

import { useState, type FormEvent } from 'react';
import { belongsTo } from '@/lib/client/device';

export function LoginForm() {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/login', {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, password }),
      });
      if (response.ok) {
        await belongsTo((await response.json()).id);
        const next = new URLSearchParams(window.location.search).get('next') ?? '/';
        // Only ever go somewhere on this site.
        const target = new URL(next, window.location.origin);
        window.location.assign(target.origin === window.location.origin ? target.pathname : '/');
        return;
      }
      setError((await response.json()).error);
    } catch {
      setError('Can’t reach the server. Check your connection.');
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit}>
      <label htmlFor="name">Username</label>
      <input id="name" className="field" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      <label htmlFor="password">Password</label>
      <input id="password" className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <span role="alert" className="error">{error}</span>
      <button className="primary" disabled={busy || !name.trim() || !password}>Sign in</button>
    </form>
  );
}
