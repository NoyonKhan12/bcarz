'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../../../auth-client';

/** Creates a console account; administrators set the initial password. */
export function StaffForm() {
  const router = useRouter();
  const [fields, setFields] = useState({ email: '', fullName: '', password: '', role: 'STAFF' });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof typeof fields) => (event: { target: { value: string } }) =>
    setFields(current => ({ ...current, [key]: event.target.value }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await api('ops/staff', { body: { ...fields, role: fields.role } });
      setFields({ email: '', fullName: '', password: '', role: 'STAFF' });
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not create the account');
    } finally {
      setPending(false);
    }
  }

  return <form className="panel-form" onSubmit={submit}>
    <strong>Create console account</strong>
    <div className="form-row">
      <label>Email<input required type="email" maxLength={254} value={fields.email} onChange={set('email')} /></label>
      <label>Full name<input required minLength={2} maxLength={100} value={fields.fullName} onChange={set('fullName')} /></label>
      <label>Role
        <select value={fields.role} onChange={set('role')}>
          <option value="STAFF">Staff</option>
          <option value="ADMIN">Administrator</option>
        </select>
      </label>
    </div>
    <label>Initial password (at least 10 characters)
      <input required type="password" autoComplete="new-password" minLength={10} maxLength={200}
        value={fields.password} onChange={set('password')} />
    </label>
    {error && <p className="action-error" role="alert">{error}</p>}
    <span><button className="action primary" disabled={pending}>{pending ? 'Creating…' : 'Create account'}</button></span>
  </form>;
}
