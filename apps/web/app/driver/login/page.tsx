'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../../auth-client';

export default function DriverLogin() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [demo, setDemo] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api('driver/auth/session', { signal: controller.signal }).then(() => {
      if (!controller.signal.aborted) window.location.replace('/driver');
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      if (!sent) {
        const result = await api<{ demoCode?: string }>('driver/auth/challenges', { body: { phone } });
        setDemo(result.demoCode ?? '');
        setSent(true);
      } else {
        await api('driver/auth/verification', { body: { phone, code } });
        window.location.replace('/driver');
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'REQUEST_FAILED');
    } finally {
      setPending(false);
    }
  }

  return <div className="login-shell">
    <form className="login-card" onSubmit={submit}>
      <span className="login-brand">
        <img className="logo-for-light" src="/brand/bcarz-horizontal-light.svg" alt="bCarz" width={130} height={41} />
        <img className="logo-for-dark" src="/brand/bcarz-horizontal-dark.svg" alt="bCarz" width={130} height={41} />
      </span>
      <h1>Driver sign-in</h1>
      {!sent ? <label>Mobile number
        <input type="tel" required pattern="01[3-9][0-9]{8}" maxLength={11} placeholder="01712345678" autoFocus
          value={phone} onChange={event => setPhone(event.target.value.replace(/\D/g, '').slice(0, 11))} />
      </label> : <label>Verification code
        <input type="text" inputMode="numeric" required maxLength={6} autoFocus autoComplete="one-time-code"
          value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
      </label>}
      {demo && <p className="console-note">Demo code: <strong>{demo}</strong></p>}
      {error && <p className="login-error" role="alert">
        {error === 'DRIVER_NOT_FOUND' ? 'No driver account uses this number.' : 'Sign-in failed. Try again.'}
      </p>}
      <button type="submit" className="action primary" disabled={pending}>
        {pending ? 'Please wait…' : sent ? 'Verify and sign in' : 'Send code'}
      </button>
    </form>
  </div>;
}
