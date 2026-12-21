'use client';

import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from './auth-client';
import { TripMap } from './trip-map';
import type { Pin, TripLocation, Zone } from './trip-map';

type SavedAddress = { id: string; label: string; address: string; pin: Pin | null };

export function useSavedAddresses(enabled: boolean) {
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  useEffect(() => {
    if (!enabled) {
      setAddresses([]);
      return;
    }
    const controller = new AbortController();
    api<SavedAddress[]>('saved-addresses', { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setAddresses(result);
    }).catch(() => {});
    return () => controller.abort();
  }, [enabled]);
  return addresses;
}

export function SavedAddressPicker({ addresses, language, onSelect, zone, stop }: {
  addresses: SavedAddress[]; language: 'en' | 'bn'; onSelect: (location: TripLocation) => void; zone?: Zone; stop: string;
}) {
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;
  const options = zone ? addresses.filter(({ pin }) => {
    const [south, west, north, east] = zone.bounds;
    return !pin || (pin.lat >= south && pin.lat <= north && pin.lng >= west && pin.lng <= east);
  }) : addresses;
  if (!options.length) return null;
  return <label className="saved-picker">{t('Use a saved address', 'সংরক্ষিত ঠিকানা ব্যবহার করুন')}
    <select aria-label={t('Use a saved address', 'সংরক্ষিত ঠিকানা ব্যবহার করুন') + ' · ' + stop}
      value="" onChange={event => {
        const selected = options.find(address => address.id === event.target.value);
        if (selected) onSelect({ address: selected.address, pin: selected.pin ?? undefined });
      }}>
      <option value="" disabled>{t('Choose an address', 'একটি ঠিকানা বেছে নিন')}</option>
      {options.map(address => <option key={address.id} value={address.id}>{address.label} · {address.address}</option>)}
    </select>
  </label>;
}

export function SavedAddresses({ language }: { language: 'en' | 'bn' }) {
  const [addresses, setAddresses] = useState<SavedAddress[]>();
  const [adding, setAdding] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const mapTrigger = useRef<HTMLButtonElement>(null);
  const [location, setLocation] = useState<TripLocation>({ address: '' });
  const { pin } = location;
  const [deleting, setDeleting] = useState('');
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;

  useEffect(() => {
    const controller = new AbortController();
    api<SavedAddress[]>('saved-addresses', { signal: controller.signal }).then(setAddresses).catch(() => {
      if (!controller.signal.aborted) setError('LIST_FAILED');
    });
    return () => controller.abort();
  }, [attempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      const result = await api<SavedAddress>('saved-addresses', { body: { label: fields.get('label'), address: location.address, pin } });
      setAddresses(items => [...(items ?? []), result]);
      setAdding(false);
      setMapOpen(false);
      setLocation({ address: '' });
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) {
        window.location.assign('/login?for=profile');
        return;
      }
      setError(failure instanceof Error ? failure.message : 'REQUEST_FAILED');
    } finally {
      setPending(false);
    }
  }

  async function remove(id: string) {
    setPending(true);
    setError('');
    try {
      await api('saved-addresses/' + id, { method: 'DELETE' });
      setAddresses(items => items?.filter(item => item.id !== id));
      setDeleting('');
    } catch {
      setError('REQUEST_FAILED');
    } finally {
      setPending(false);
    }
  }

  return <section className="saved-addresses" id="saved-addresses" aria-labelledby="saved-addresses-heading">
    <div className="saved-addresses-heading">
      <h2 id="saved-addresses-heading">{t('Saved addresses', 'সংরক্ষিত ঠিকানা')}</h2>
      {!adding && addresses && <button className="language" type="button" onClick={() => { setAdding(true); setError(''); }}>
        {t('Add an address', 'ঠিকানা যোগ করুন')}
      </button>}
    </div>
    {!addresses && !error && <p role="status">{t('Loading saved addresses…', 'সংরক্ষিত ঠিকানা লোড হচ্ছে…')}</p>}
    {addresses?.length === 0 && !adding && <p>{t('Save addresses to reuse when you book or request a quote.', 'বুকিং বা ভাড়ার অনুরোধে আবার ব্যবহারের জন্য ঠিকানা সংরক্ষণ করুন।')}</p>}
    {addresses && addresses.length > 0 && <ul className="saved-address-list">
      {addresses.map(item => <li key={item.id}>
        <div><strong>{item.label}</strong><span>{item.address}</span>{item.pin && <small>{t('Map location saved', 'মানচিত্রের অবস্থান সংরক্ষিত')}</small>}</div>
        {deleting === item.id ? <div className="saved-address-actions">
          <button className="language danger-action" type="button" disabled={pending} onClick={() => remove(item.id)}>
            {t('Confirm removal', 'ঠিকানা সরান')}
          </button>
          <button className="language" type="button" disabled={pending} onClick={() => setDeleting('')}>{t('Keep', 'রাখুন')}</button>
        </div> : <button className="language" type="button" onClick={() => setDeleting(item.id)} disabled={pending}>{t('Remove', 'সরান')}</button>}
      </li>)}
    </ul>}
    {adding && <form className="saved-address-form" onSubmit={save} aria-busy={pending}>
      <label>{t('Label', 'নাম')}
        <input name="label" autoFocus required minLength={2} maxLength={60} placeholder={t('Home or work', 'বাড়ি বা কর্মস্থল')} />
      </label>
      <label>{t('Address or landmark', 'ঠিকানা বা পরিচিত স্থান')}
        <input name="address" value={location.address}
          onChange={event => setLocation(previous => ({ ...previous, address: event.target.value }))}
          required minLength={3} maxLength={120} />
      </label>
      <div className="map-actions">
        <button ref={mapTrigger} className="text-button" type="button" onClick={() => setMapOpen(value => !value)} aria-expanded={mapOpen}>
          {mapOpen ? t('Close map', 'মানচিত্র বন্ধ করুন') : pin ? t('Edit map location', 'মানচিত্রের অবস্থান বদলান') : t('Set map location', 'মানচিত্রে অবস্থান নির্ধারণ করুন')}
        </button>
        {pin && <button className="text-button" type="button" onClick={() => setLocation({ address: location.address })}>{t('Remove map location', 'মানচিত্রের অবস্থান সরান')}</button>}
      </div>
      {mapOpen && <TripMap zoneId="bangladesh" location={location} onLocation={setLocation}
        label={t('Saved address map', 'সংরক্ষিত ঠিকানার মানচিত্র')} bn={language === 'bn'}
        onClose={() => {
          setMapOpen(false);
          mapTrigger.current?.focus({ preventScroll: true });
        }} />}
      <div className="profile-actions">
        <button className="primary" type="submit" disabled={pending}>{t('Save address', 'ঠিকানা সংরক্ষণ করুন')}</button>
        <button className="language" type="button" disabled={pending} onClick={() => {
          setAdding(false);
          setMapOpen(false);
          setLocation({ address: '' });
          setError('');
        }}>{t('Cancel', 'বাতিল করুন')}</button>
      </div>
    </form>}
    {error && <p className="message error" role="alert">
      {error === 'SAVED_ADDRESS_LABEL_EXISTS' ? t('An address with that label already exists.', 'এই নামে একটি ঠিকানা রয়েছে।')
        : error === 'SAVED_ADDRESS_LIMIT' ? t('Remove an address before adding another.', 'নতুন ঠিকানা যোগ করার আগে একটি ঠিকানা সরান।')
        : t('Could not complete this address request. Try again.', 'ঠিকানার অনুরোধটি সম্পন্ন হয়নি। আবার চেষ্টা করুন।')}
      {error === 'LIST_FAILED' && <button className="language" type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>
        {t('Retry', 'আবার চেষ্টা করুন')}
      </button>}
    </p>}
  </section>;
}
