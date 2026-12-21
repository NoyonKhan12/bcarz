'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../../../auth-client';

const services = ['city', 'airport', 'interdistrict', 'return'];
const vehicleClasses = ['sedan', 'suv', 'mpv', 'micro', 'hiace', 'coaster'];

type Fields = {
  service: string; pickup: string; destination: string; vehicleClass: string;
  taka: string; percent: string; duration: string; turnaround: string; cancellation: string; publish: boolean;
};

const initial: Fields = {
  service: 'city', pickup: '', destination: '', vehicleClass: 'sedan',
  taka: '', percent: '30', duration: '480', turnaround: '60', cancellation: '1440', publish: false,
};

/** Creates a new rate-card version; publishing swaps the live fare for the route in one transaction. */
export function RateForm() {
  const router = useRouter();
  const [fields, setFields] = useState<Fields>(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const set = (key: keyof Fields) => (event: { target: { value: string; type?: string; checked?: boolean } }) =>
    setFields(current => ({ ...current, [key]: event.target.type === 'checkbox' ? !!event.target.checked : event.target.value }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    const totalPaisa = Math.round(Number.parseFloat(fields.taka) * 100);
    const advanceBps = Math.round(Number.parseFloat(fields.percent) * 100);
    try {
      await api('ops/rates', { body: {
        service: fields.service, pickup: fields.pickup, destination: fields.destination, vehicleClass: fields.vehicleClass,
        totalPaisa, advanceBps, durationMinutes: Number(fields.duration),
        turnaroundMinutes: Number(fields.turnaround), cancellationMinutes: Number(fields.cancellation),
        publish: fields.publish,
      } });
      setFields({ ...initial });
      router.refresh();
    } catch (failure) {
      const message = failure instanceof ApiError ? failure.message : 'Could not create the rate version';
      setError(message === 'INVALID_AIRPORT_ROUTE'
        ? 'Use a configured airport zone at one end and a configured non-airport zone at the other.'
        : message);
    } finally {
      setPending(false);
    }
  }

  return <form className="panel-form" onSubmit={submit}>
    <strong>New rate version</strong>
    <div className="form-row">
      <label>Service
        <select value={fields.service} onChange={set('service')}>
          {services.map(name => <option key={name} value={name}>{name === 'return' ? 'Round trip' : name === 'airport' ? 'Airport transfer' : name === 'interdistrict' ? 'Inter city' : name}</option>)}
        </select>
      </label>
      <label>Pickup zone<input required value={fields.pickup} onChange={set('pickup')} placeholder="dhaka" maxLength={48} /></label>
      <label>Destination zone<input required value={fields.destination} onChange={set('destination')} placeholder="savar" maxLength={48} /></label>
      <label>Vehicle class
        <select value={fields.vehicleClass} onChange={set('vehicleClass')}>
          {vehicleClasses.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
    </div>
    <div className="form-row">
      <label>Total fare (৳)<input required type="number" min="1" step="0.01" value={fields.taka} onChange={set('taka')} /></label>
      <label>Advance (%)<input required type="number" min="0.01" max="100" step="0.01" value={fields.percent} onChange={set('percent')} /></label>
      <label>Duration (min)<input required type="number" min="1" max="20160" value={fields.duration} onChange={set('duration')} /></label>
      <label>Turnaround (min)<input required type="number" min="0" max="20160" value={fields.turnaround} onChange={set('turnaround')} /></label>
      <label>Cancellation cutoff (min before pickup)<input required type="number" min="0" max="20160" value={fields.cancellation} onChange={set('cancellation')} /></label>
    </div>
    <label style={{ display: 'flex', gap: '.4rem', alignItems: 'center' }}>
      <input type="checkbox" checked={fields.publish} onChange={set('publish')}
        style={{ width: '1rem', minHeight: 0, margin: 0 }} />
      Publish immediately (replaces the current live fare for this route)
    </label>
    {error && <p className="action-error" role="alert">{error}</p>}
    <span><button className="action primary" disabled={pending}>{pending ? 'Saving…' : 'Create version'}</button></span>
  </form>;
}
