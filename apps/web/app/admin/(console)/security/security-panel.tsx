'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../../../auth-client';

type Status = 'NONE' | 'PENDING' | 'ACTIVE';
type Enrollment = { secret: string; otpauthUri: string; recoveryCodes: string[] };

export function SecurityPanel({ initialStatus }: { initialStatus: Status }) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function startEnroll() {
    setPending(true);
    setError('');
    try {
      const result = await api<Enrollment>('ops/auth/mfa/enroll', { body: {} });
      setEnrollment(result);
    } catch {
      setError('Could not start enrollment. Try again.');
    } finally {
      setPending(false);
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await api('ops/auth/mfa/confirm', { body: { code } });
      setStatus('ACTIVE');
      setEnrollment(null);
      setCode('');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError && failure.message === 'INVALID_MFA_CODE'
        ? 'That code did not match. Check your authenticator app and try again.' : 'Could not confirm enrollment.');
    } finally {
      setPending(false);
    }
  }

  async function disable() {
    if (!window.confirm('Turn off two-factor authentication for your account?')) return;
    setPending(true);
    setError('');
    try {
      await api('ops/auth/mfa/disable', { body: {} });
      setStatus('NONE');
      router.refresh();
    } catch {
      setError('Could not disable two-factor authentication.');
    } finally {
      setPending(false);
    }
  }

  if (enrollment) {
    return <div className="panel-form">
      <strong>Scan this in your authenticator app</strong>
      <p>Or enter this key manually: <code className="mono">{enrollment.secret}</code></p>
      <p><a href={enrollment.otpauthUri}>Open in an authenticator app</a> (on the same device)</p>
      <strong>Save these recovery codes</strong>
      <p className="console-note">Each code works once if you lose access to your authenticator app. They will not be shown again.</p>
      <ul className="mono">{enrollment.recoveryCodes.map(recoveryCode => <li key={recoveryCode}>{recoveryCode}</li>)}</ul>
      <form className="panel-form" onSubmit={confirm}>
        <label>Enter the current 6-digit code to finish setup
          <input required pattern="\d{6}" maxLength={6} inputMode="numeric" autoComplete="one-time-code"
            value={code} onChange={event => setCode(event.target.value.trim())} />
        </label>
        {error && <p className="action-error" role="alert">{error}</p>}
        <span><button className="action primary" disabled={pending}>{pending ? 'Confirming…' : 'Confirm'}</button></span>
      </form>
    </div>;
  }

  return <div className="panel-form">
    <strong>Two-factor authentication</strong>
    <p>Status: <span className={status === 'ACTIVE' ? 'pill on' : 'pill off'}>{status === 'ACTIVE' ? 'enabled' : 'disabled'}</span></p>
    {error && <p className="action-error" role="alert">{error}</p>}
    <span>
      {status === 'ACTIVE'
        ? <button className="action danger" disabled={pending} onClick={disable}>Turn off</button>
        : <button className="action primary" disabled={pending} onClick={startEnroll}>{pending ? 'Starting…' : 'Set up'}</button>}
    </span>
  </div>;
}
