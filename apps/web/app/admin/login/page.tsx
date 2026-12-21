'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../../auth-client';

type LoginResult = { mfaRequired: true; challengeToken: string } | { email: string; fullName: string; role: string };

export default function AdminLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // An active staff session goes straight to the console.
    const controller = new AbortController();
    api('ops/auth/session', { signal: controller.signal }).then(() => {
      if (!controller.signal.aborted) window.location.replace('/admin');
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      const result = await api<LoginResult>('ops/auth/login', { body: { email, password } });
      if ('mfaRequired' in result) {
        setChallengeToken(result.challengeToken);
        setPending(false);
        return;
      }
      window.location.replace('/admin');
    } catch (failure) {
      setError(failure instanceof Error && failure.message === 'INVALID_CREDENTIALS'
        ? 'Email or password is incorrect.' : 'Sign-in failed. Try again.');
      setPending(false);
    }
  }

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await api('ops/auth/mfa/verification', { body: { challengeToken, code } });
      window.location.replace('/admin');
    } catch {
      setError('That code is incorrect or expired.');
      setPending(false);
    }
  }

  if (challengeToken) {
    return <div className="login-shell">
      <form className="login-card" onSubmit={submitCode}>
        <span className="login-brand">
          <img className="logo-for-light" src="/brand/bcarz-horizontal-light.svg" alt="bCarz" width={130} height={41} />
          <img className="logo-for-dark" src="/brand/bcarz-horizontal-dark.svg" alt="bCarz" width={130} height={41} />
        </span>
        <h1>Enter your authenticator code</h1>
        <label>Verification code
          <input type="text" inputMode="text" autoComplete="one-time-code" autoFocus required maxLength={10}
            value={code} onChange={event => setCode(event.target.value.trim())} />
        </label>
        {error && <p className="login-error" role="alert">{error}</p>}
        <button type="submit" className="action primary" disabled={pending}>
          {pending ? 'Verifying…' : 'Verify'}
        </button>
      </form>
    </div>;
  }

  return <div className="login-shell">
    <form className="login-card" onSubmit={submit}>
      <span className="login-brand">
        <img className="logo-for-light" src="/brand/bcarz-horizontal-light.svg" alt="bCarz" width={130} height={41} />
        <img className="logo-for-dark" src="/brand/bcarz-horizontal-dark.svg" alt="bCarz" width={130} height={41} />
      </span>
      <h1>Operations console</h1>
      <label>Email
        <input type="email" name="email" autoComplete="username" required maxLength={254}
          value={email} onChange={event => setEmail(event.target.value)} />
      </label>
      <label>Password
        <input type="password" name="password" autoComplete="current-password" required minLength={10} maxLength={200}
          value={password} onChange={event => setPassword(event.target.value)} />
      </label>
      {error && <p className="login-error" role="alert">{error}</p>}
      <button type="submit" className="action primary" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  </div>;
}
