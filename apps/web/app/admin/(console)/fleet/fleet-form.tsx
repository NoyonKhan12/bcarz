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

const fieldStyle = { minHeight: 0, padding: '.3rem .4rem', fontSize: '.8rem' };

/** Edits a driver's name/phone/photo or a vehicle's model/plate inline. */
export function ProfileEditor({ id, kind, driverName, driverPhone, driverPhotoKey, vehicleModel, vehiclePlate }: {
  id: string; kind: string; driverName: string | null; driverPhone: string | null; driverPhotoKey: string | null;
  vehicleModel: string | null; vehiclePlate: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(driverName ?? '');
  const [phone, setPhone] = useState(driverPhone ?? '');
  const [photoKey, setPhotoKey] = useState(driverPhotoKey ?? '');
  const [model, setModel] = useState(vehicleModel ?? '');
  const [plate, setPlate] = useState(vehiclePlate ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      if (kind === 'driver') await api(`ops/fleet/${id}/driver-profile`, { body: { name, phone, photoKey: photoKey || undefined } });
      else await api(`ops/fleet/${id}/vehicle-profile`, { body: { model, plate } });
      setOpen(false);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not save the profile');
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return <span className="action-wrap">
      {kind === 'driver'
        ? (driverName ? <span>{driverName}<br /><span className="muted mono">{driverPhone}</span></span> : <span className="muted">unnamed</span>)
        : (vehicleModel || vehiclePlate ? <span>{vehicleModel}<br /><span className="muted mono">{vehiclePlate}</span></span> : <span className="muted">unset</span>)}
      <button type="button" className="action" onClick={() => setOpen(true)}>Edit</button>
    </span>;
  }

  return <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '.3rem' }}>
    {kind === 'driver'
      ? <>
        <input required placeholder="Name" value={name} onChange={event => setName(event.target.value)} style={fieldStyle} />
        <input required placeholder="Phone (01…)" value={phone} onChange={event => setPhone(event.target.value)} style={fieldStyle} />
        <input placeholder="Photo URL (optional)" value={photoKey} onChange={event => setPhotoKey(event.target.value)} style={fieldStyle} />
      </>
      : <>
        <input required placeholder="Model" value={model} onChange={event => setModel(event.target.value)} style={fieldStyle} />
        <input required placeholder="Plate" value={plate} onChange={event => setPlate(event.target.value)} style={fieldStyle} />
      </>}
    <span>
      <button type="submit" className="action primary" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
      <button type="button" className="action" onClick={() => setOpen(false)}>Cancel</button>
    </span>
    {error && <span className="action-error" role="alert">{error}</span>}
  </form>;
}

/** Schedules a maintenance window for a vehicle or driver using the booking reservation mechanism. */
export function MaintenanceScheduler({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    try {
      await api(`ops/fleet/${id}/maintenance`, {
        body: { startAt: new Date(startAt).toISOString(), endAt: new Date(endAt).toISOString(), reason: reason || undefined },
      });
      setOpen(false);
      setStartAt('');
      setEndAt('');
      setReason('');
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'Could not schedule maintenance');
    } finally {
      setPending(false);
    }
  }

  if (!open) return <button type="button" className="action" onClick={() => setOpen(true)}>Schedule maintenance</button>;

  return <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '.3rem' }}>
    <input required type="datetime-local" aria-label="Start" value={startAt} onChange={event => setStartAt(event.target.value)} style={fieldStyle} />
    <input required type="datetime-local" aria-label="End" value={endAt} onChange={event => setEndAt(event.target.value)} style={fieldStyle} />
    <input placeholder="Reason (optional)" value={reason} onChange={event => setReason(event.target.value)} style={fieldStyle} />
    <span>
      <button type="submit" className="action primary" disabled={pending}>{pending ? 'Scheduling…' : 'Schedule'}</button>
      <button type="button" className="action" onClick={() => setOpen(false)}>Cancel</button>
    </span>
    {error && <span className="action-error" role="alert">{error}</span>}
  </form>;
}
