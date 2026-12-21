'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../../../auth-client';

const vehicleClasses = ['sedan', 'suv', 'mpv', 'micro', 'hiace', 'coaster'];

/** Adds a vehicle or driver to the Dhaka branch inventory. */
export function FleetForm() {
  const router = useRouter();
  const [kind, setKind] = useState<'vehicle' | 'driver'>('vehicle');
  const [vehicleClass, setVehicleClass] = useState('sedan');
  const [eligibleUntil, setEligibleUntil] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await api('ops/fleet', { body: {
        kind, vehicleClass: kind === 'vehicle' ? vehicleClass : undefined,
        eligibleUntil: eligibleUntil || 'infinity',
      } });
      setEligibleUntil('');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not add the resource');
    } finally {
      setPending(false);
    }
  }

  return <form className="panel-form" onSubmit={submit}>
    <strong>Add fleet resource</strong>
    <div className="form-row">
      <label>Kind
        <select value={kind} onChange={event => setKind(event.target.value as 'vehicle' | 'driver')}>
          <option value="vehicle">Vehicle</option>
          <option value="driver">Driver</option>
        </select>
      </label>
      {kind === 'vehicle' && <label>Vehicle class
        <select value={vehicleClass} onChange={event => setVehicleClass(event.target.value)}>
          {vehicleClasses.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>}
      <label>Eligible until
        <input type="date" value={eligibleUntil} onChange={event => setEligibleUntil(event.target.value)}
          placeholder="Blank means indefinitely" />
      </label>
    </div>
    {error && <p className="action-error" role="alert">{error}</p>}
    <span><button className="action primary" disabled={pending}>{pending ? 'Adding…' : 'Add resource'}</button></span>
  </form>;
}

/** Edits the eligibility horizon of one fleet row. */
export function EligibilityInput({ id, current }: { id: string; current: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (pending || !value) return;
    setPending(true);
    setError('');
    try {
      await api(`ops/fleet/${id}/state`, { body: { eligibleUntil: value } });
      setValue('');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not update eligibility');
    } finally {
      setPending(false);
    }
  }

  return <span className="action-wrap">
    <input type="date" aria-label="Eligible until" value={value}
      style={{ width: '9.5rem', minHeight: 0, margin: 0, padding: '.3rem .4rem', fontSize: '.8rem' }}
      onChange={event => setValue(event.target.value)} />
    <button type="button" className="action" disabled={pending || !value} onClick={submit}>
      {pending ? 'Saving…' : 'Set'}
    </button>
    {error && <span className="action-error" role="alert">{error}</span>}
    <span className="muted" style={{ fontSize: '.78rem' }}>now: {current === null ? 'indefinite' : current.slice(0, 10)}</span>
  </span>;
}
