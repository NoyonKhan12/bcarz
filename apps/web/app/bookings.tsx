'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from './auth-client';
import { BookingId } from './booking-id';
import { PaymentAction } from './payment-action';
import { airportDirectionForDestination, airportTransferLabels, tripDirectionLabels, vehicles, zoneNames } from './booking-labels';
import type { TripLocation } from './trip-map';

type BookingStatus = 'HELD' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED' | 'NO_SHOW';
// The backend embeds a region id in the stored snapshot for services that use one (see
// catalog/quote.controller.ts's quote()); TripLocation itself doesn't declare it since not every
// trip has one, but a reschedule needs to resend the exact same region the original quote used.
type BookingLocation = TripLocation & { region?: string };
type Booking = {
  id: string;
  booking_code: string;
  payment_review: boolean;
  status: BookingStatus;
  pickup_at: string;
  expires_at: string;
  cancellation_at: string;
  return_at: string | null;
  service: string;
  vehicle_class: string;
  pickup_zone: string;
  destination_zone: string;
  pickup_location: BookingLocation | null;
  dropoff_location: BookingLocation | null;
  total_paisa: string | null;
  advance_paisa: string | null;
  paid_paisa: string | null;
  paid_at: string | null;
  refunded_paisa: string | null;
  refunded_at: string | null;
};

function dhakaInstant(date: string, time: string): string | undefined {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(time)) return undefined;
  const instant = new Date(date + 'T' + time + ':00+06:00');
  return instant.getTime() > Date.now() ? instant.toISOString() : undefined;
}

function todayInDhaka(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}

function RescheduleForm({ language, pending, onReschedule, onCancel }: {
  language: 'en' | 'bn'; pending: boolean;
  onReschedule: (at: string) => void; onCancel: () => void;
}) {
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [invalid, setInvalid] = useState(false);
  const today = todayInDhaka();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const at = dhakaInstant(date, time);
    if (!at) { setInvalid(true); return; }
    setInvalid(false);
    onReschedule(at);
  }

  return <form className="saved-address-form" onSubmit={submit}>
    <p>{t('Choose a new pickup date and time for this trip.', 'এই যাত্রার জন্য নতুন তারিখ ও সময় বেছে নিন।')}</p>
    <label>{t('New pickup date', 'নতুন তারিখ')}
      <input type="date" required min={today} value={date} disabled={pending}
        onChange={event => setDate(event.target.value)} />
    </label>
    <label>{t('New pickup time', 'নতুন সময়')}
      <input type="time" required value={time} disabled={pending}
        onChange={event => setTime(event.target.value)} />
    </label>
    {invalid && <p className="message error" role="alert">{t('Choose a pickup time in the future.', 'ভবিষ্যতের একটি সময় বেছে নিন।')}</p>}
    <div className="booking-record-actions">
      <button type="submit" className="language" disabled={pending}>
        {pending ? t('Rescheduling…', 'সময় পরিবর্তন হচ্ছে…') : t('Confirm new time', 'নতুন সময় নিশ্চিত করুন')}
      </button>
      <button type="button" className="language" disabled={pending} onClick={onCancel}>{t('Keep current time', 'বর্তমান সময় রাখুন')}</button>
    </div>
  </form>;
}

const statusNames: Record<BookingStatus, { en: string; bn: string }> = {
  HELD: { en: 'On hold', bn: 'সংরক্ষিত' },
  CONFIRMED: { en: 'Confirmed', bn: 'নিশ্চিত' },
  IN_PROGRESS: { en: 'In progress', bn: 'চলমান' },
  COMPLETED: { en: 'Completed', bn: 'সম্পন্ন' },
  CANCELLED: { en: 'Cancelled', bn: 'বাতিল' },
  EXPIRED: { en: 'Expired', bn: 'মেয়াদ শেষ' },
  NO_SHOW: { en: 'Missed pickup', bn: 'যাত্রা হয়নি' },
};

const serviceNames: Record<string, { en: string; bn: string }> = {
  city: { en: 'City Package', bn: 'সিটি প্যাকেজ' },
  interdistrict: { en: 'Inter City', bn: 'শহর থেকে শহর' },
};

function isActive(status: BookingStatus) {
  return status === 'HELD' || status === 'CONFIRMED' || status === 'IN_PROGRESS';
}

export function Bookings({ demo, onlinePayments, language, money }: {
  demo: boolean; onlinePayments: boolean; language: 'en' | 'bn'; money: (paisa: string) => string;
}) {
  const [items, setItems] = useState<Booking[]>();
  const [filter, setFilter] = useState<'all' | 'active' | 'past'>('all');
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState('');
  const [confirmId, setConfirmId] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState(false);
  const [paging, setPaging] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [rescheduleId, setRescheduleId] = useState('');
  const t = (en: string, bn: string) => language === 'bn' ? bn : en;
  const date = new Intl.DateTimeFormat(language === 'bn' ? 'bn-BD' : 'en-BD', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka',
  });

  useEffect(() => {
    const controller = new AbortController();
    api<Booking[]>('bookings', { signal: controller.signal }).then(page => {
      setItems(page);
      setMore(page.length === 25);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof ApiError && failure.status === 401 ? 'session' : 'list');
    });
    return () => controller.abort();
  }, [attempt]);

  async function loadMore() {
    const cursor = items?.at(-1)?.id;
    if (!cursor || paging) return;
    setPaging(true);
    setError('');
    try {
      const page = await api<Booking[]>('bookings?before=' + encodeURIComponent(cursor));
      setItems(current => [...(current ?? []), ...page]);
      setMore(page.length === 25);
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 401 ? 'session' : 'more');
    } finally {
      setPaging(false);
    }
  }

  async function cancelBooking(booking: Booking) {
    setActionId(booking.id);
    setError('');
    setActionMessage('');
    const path = 'bookings/' + booking.id;
    try {
      const updated = await api<Pick<Booking, 'status'>>(path + '/cancellations', { body: {} });
      setItems(current => current?.map(item => item.id === booking.id ? { ...item, status: updated.status } : item));
      setConfirmId('');
      setActionMessage(t('Booking cancelled.', 'বুকিং বাতিল হয়েছে।'));
      const refreshed = await api<Booking>(path);
      setItems(current => current?.map(item => item.id === booking.id ? refreshed : item));
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 401 ? 'session' : 'action');
    } finally {
      setActionId('');
    }
  }

  async function reschedule(booking: Booking, at: string) {
    setActionId(booking.id);
    setError('');
    setActionMessage('');
    try {
      const quote = await api<{ id: string }>('quotes', { body: {
        service: booking.service, pickup: booking.pickup_zone, destination: booking.destination_zone,
        vehicleClass: booking.vehicle_class, at,
        pickupLocation: { address: booking.pickup_location?.address ?? '', pin: booking.pickup_location?.pin },
        dropoffLocation: { address: booking.dropoff_location?.address ?? '', pin: booking.dropoff_location?.pin },
        pickupRegion: booking.pickup_location?.region, dropoffRegion: booking.dropoff_location?.region,
        idempotencyKey: crypto.randomUUID(),
      } });
      const change = await api<{ id: string }>(`bookings/${booking.id}/changes`, { body: { quoteId: quote.id } });
      const updated = await api<Booking>(`bookings/${booking.id}/changes/${change.id}/acceptance`, { body: {} });
      setItems(current => current?.map(item => item.id === booking.id ? updated : item));
      setRescheduleId('');
      setActionMessage(t('Pickup time updated.', 'যাত্রার সময় পরিবর্তন হয়েছে।'));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) { setError('session'); return; }
      const code = failure instanceof ApiError ? failure.message : '';
      setError(code === 'AVAILABILITY_CHANGED' ? 'reschedule-unavailable' : 'action');
    } finally {
      setActionId('');
    }
  }

  const seatsFormat = new Intl.NumberFormat(language === 'bn' ? 'bn-BD' : 'en-BD');
  const displayed = items?.filter(booking => filter === 'all' || (filter === 'active') === isActive(booking.status));

  return <div className="bookings-view">
    {items && items.length > 0 && <div className="bookings-filters" role="group" aria-label={t('Filter bookings', 'বুকিং বাছাই করুন')}>
      {(['all', 'active', 'past'] as const).map(option => <button type="button" key={option} aria-pressed={filter === option}
        onClick={() => setFilter(option)}>{option === 'all' ? t('All', 'সব') : option === 'active' ? t('Active', 'সক্রিয়') : t('Past', 'আগের')}</button>)}
    </div>}
    {!items && !error && <p className="bookings-state" role="status">{t('Loading your bookings…', 'আপনার বুকিং লোড হচ্ছে…')}</p>}
    {displayed?.length === 0 && <div className="bookings-state">
      <p>{items?.length ? t('No bookings match this filter.', 'এই বাছাইয়ে কোনো বুকিং নেই।') : t('You haven’t booked a ride yet.', 'আপনি এখনও কোনো গাড়ি বুক করেননি।')}</p>
      {!items?.length && <a className="primary sign-in-link" href="/#booking">{t('Book a ride', 'গাড়ি বুক করুন')}</a>}
    </div>}
    <div className="bookings-list">
      {displayed?.map(booking => {
        const pickup = booking.pickup_location?.address || zoneNames[booking.pickup_zone]?.[language] || booking.pickup_zone;
        const dropoff = booking.dropoff_location?.address || zoneNames[booking.destination_zone]?.[language] || booking.destination_zone;
        const cancellable = booking.status === 'HELD' || (demo && !onlinePayments && !booking.paid_paisa &&
          booking.status === 'CONFIRMED' && Date.parse(booking.cancellation_at) >= Date.now());
        // Round-trip reschedule isn't offered here: shifting the outbound leg alone could violate
        // the 24h outbound-to-return window the original booking's quote satisfied, and shifting
        // both legs in lockstep is a bigger UI than this pilot-scope action warrants.
        const reschedulable = (booking.status === 'HELD' || booking.status === 'CONFIRMED') && booking.service !== 'return';
        const vehicle = vehicles[booking.vehicle_class];
        const direction = tripDirectionLabels[booking.service === 'return' ? 'roundTrip' : 'oneWay'][language];
        const serviceName = booking.service === 'airport'
          ? airportTransferLabels[airportDirectionForDestination(booking.destination_zone)][language]
          : serviceNames[booking.service]?.[language] ?? booking.service;
        const vehicleName = vehicle?.[language] ?? booking.vehicle_class;
        const active = isActive(booking.status);
        const paid = BigInt(booking.paid_paisa ?? '0');
        const advance = booking.advance_paisa ? BigInt(booking.advance_paisa) : null;
        const total = booking.total_paisa ? BigInt(booking.total_paisa) : null;
        const upfront = advance !== null && advance > paid ? advance - paid : 0n;
        const remainder = total !== null && advance !== null && total > advance ? total - advance : 0n;

        return <article className="booking-record" key={booking.id} aria-labelledby={`booking-title-${booking.id}`}>
          <div className="booking-record-header">
            <div>
              <h2 id={`booking-title-${booking.id}`}>{direction}{booking.service !== 'return' && ` · ${serviceName}`}</h2>
              <time dateTime={booking.pickup_at}>{date.format(new Date(booking.pickup_at))} · {t('Dhaka time', 'ঢাকা সময়')}</time>
            </div>
            <span className={'booking-status booking-status-' + booking.status.toLowerCase()}>{statusNames[booking.status]?.[language] ?? booking.status}</span>
          </div>

          <BookingId id={booking.booking_code} language={language} />
          <div className="booking-overview">
            <dl className="booking-route">
              <div><dt>{t('Pickup', 'যাত্রার স্থান')}</dt><dd>{pickup}</dd>
                {booking.pickup_location?.regionName && <small>{booking.pickup_location.regionName[language]}</small>}
              </div>
              <div><dt>{t('Drop-off', 'গন্তব্য')}</dt><dd>{dropoff}</dd>
                {booking.dropoff_location?.regionName && <small>{booking.dropoff_location.regionName[language]}</small>}
              </div>
              {booking.return_at && <div><dt>{t('Return to', 'ফেরার গন্তব্য')}</dt><dd>{pickup}</dd></div>}
            </dl>
            <div className="booking-vehicle">
              {vehicle && <span className="booking-vehicle-photo" aria-hidden="true" style={{ backgroundPosition: vehicle.photo }} />}
              <div>
                <strong>{vehicleName}</strong>
                {vehicle && <small>{seatsFormat.format(vehicle.seats)} {t('passenger seats', 'যাত্রীর আসন')}</small>}
              </div>
            </div>
          </div>

          <details className="booking-disclosure">
            <summary>
              <span>{t('Trip and payment details', 'যাত্রা ও পেমেন্টের বিবরণ')}</span>
              {total !== null && <span className="booking-total">{money(total.toString())}</span>}
              <span className="booking-record-chevron" aria-hidden="true" />
            </summary>
            <div className="booking-record-details">
              <div className="booking-detail-grid">
                <section>
                  <h3>{t('Trip details', 'যাত্রার বিবরণ')}</h3>
                  <dl>
                    {booking.return_at && <div><dt>{t('Return departure · Dhaka time', 'ফেরার সময় · ঢাকা সময়')}</dt>
                      <dd><time dateTime={booking.return_at}>{date.format(new Date(booking.return_at))}</time></dd>
                    </div>}
                    {booking.status === 'HELD' && <div><dt>{t('Hold expires', 'সংরক্ষণের মেয়াদ')}</dt>
                      <dd>{date.format(new Date(booking.expires_at))}</dd>
                    </div>}
                    {cancellable && booking.status === 'CONFIRMED' && <div><dt>{t('Cancel before', 'বাতিলের শেষ সময়')}</dt>
                      <dd>{date.format(new Date(booking.cancellation_at))}</dd>
                    </div>}
                  </dl>
                  {(booking.pickup_location?.pin || booking.dropoff_location?.pin) && <div className="booking-map-links">
                    {([['pickup', booking.pickup_location?.pin], ['dropoff', booking.dropoff_location?.pin]] as const).map(([key, pin]) =>
                      pin && <a key={key} className="back-link" target="_blank" rel="noreferrer"
                        href={`https://www.openstreetmap.org/?mlat=${pin.lat}&mlon=${pin.lng}#map=16/${pin.lat}/${pin.lng}`}>
                        {key === 'pickup' ? t('Pickup on map', 'মানচিত্রে যাত্রার স্থান') : t('Drop-off on map', 'মানচিত্রে গন্তব্য')}
                      </a>)}
                  </div>}
                </section>
                <section className="booking-payment">
                  <h3>{t('Payment summary', 'পেমেন্টের বিবরণ')}</h3>
                  <dl>
                    {total !== null && <div><dt>{t('Quoted total', 'মোট ভাড়া')}</dt><dd>{money(total.toString())}</dd></div>}
                    {booking.status === 'HELD' && upfront > 0n && <div><dt>{t('Advance to Pay', 'অগ্রিম বাকি')}</dt><dd>{money(upfront.toString())}</dd></div>}
                    {booking.paid_paisa && <div><dt>{t('Advance paid', 'অগ্রিম পরিশোধিত')}</dt><dd>{money(booking.paid_paisa)}</dd></div>}
                    {active && total !== null && advance !== null && <div><dt>{t('Balance after advance', 'অগ্রিমের পর বাকি')}</dt><dd>{money(remainder.toString())}</dd></div>}
                  </dl>
                  {booking.payment_review && <p className="payment-notice" role="status">{t('A payment needs review. Contact support before paying again.', 'একটি পেমেন্ট পর্যালোচনায় আছে। আবার পেমেন্টের আগে সহায়তায় যোগাযোগ করুন।')} <a href="/contact-us" className="back-link">{t('Contact support', 'সহায়তা')}</a></p>}
                  {booking.status === 'HELD' && upfront > 0n && !booking.payment_review &&
                    <PaymentAction bookingId={booking.id} enabled={onlinePayments} amount={money(upfront.toString())} language={language} />}
                </section>
              </div>
              {reschedulable && rescheduleId === booking.id && <RescheduleForm language={language}
                pending={actionId === booking.id} onReschedule={at => reschedule(booking, at)} onCancel={() => setRescheduleId('')} />}
              {(cancellable || reschedulable) && <div className="booking-record-actions">
                {reschedulable && rescheduleId !== booking.id && confirmId !== booking.id && <button type="button" className="language"
                  disabled={!!actionId} onClick={() => setRescheduleId(booking.id)}>{t('Change pickup time', 'যাত্রার সময় পরিবর্তন করুন')}</button>}
                {cancellable && confirmId !== booking.id && rescheduleId !== booking.id && <button type="button" className="language danger-action" disabled={!!actionId}
                  onClick={() => setConfirmId(booking.id)}>{t('Cancel booking', 'বুকিং বাতিল করুন')}</button>}
                {cancellable && confirmId === booking.id && <>
                  <p>{t('Cancel this booking and release the vehicle?', 'বুকিং বাতিল করে গাড়ি ছেড়ে দেবেন?')}</p>
                  <button type="button" className="language danger-action" disabled={!!actionId}
                    onClick={() => cancelBooking(booking)}>{t('Confirm cancellation', 'বাতিল নিশ্চিত করুন')}</button>
                  <button type="button" className="language" disabled={!!actionId} onClick={() => setConfirmId('')}>{t('Keep booking', 'বুকিং রাখুন')}</button>
                </>}
              </div>}
            </div>
          </details>
        </article>;
      })}
    </div>
    {more && <button className="language bookings-more" type="button" onClick={loadMore} disabled={paging}>
      {paging ? t('Loading…', 'লোড হচ্ছে…') : t('Load more bookings', 'আরও বুকিং দেখুন')}
    </button>}
    {actionMessage && <p className="message success" role="status">{actionMessage}</p>}
    {error && <p className="message error" role="alert">
      {error === 'session'
        ? <a href="/login?for=account" className="back-link">{t('Your session expired. Sign in again.', 'সেশনের মেয়াদ শেষ। আবার সাইন ইন করুন।')}</a>
        : error === 'reschedule-unavailable'
        ? t('No vehicle is available for that time. Choose another.', 'ওই সময়ে কোনো গাড়ি পাওয়া যাচ্ছে না। অন্য সময় বেছে নিন।')
        : t('Could not complete this request. Please try again.', 'অনুরোধটি সম্পন্ন হয়নি। আবার চেষ্টা করুন।')}
      {error === 'list' && <button className="language" type="button" onClick={() => {
        setError('');
        setAttempt(value => value + 1);
      }}>{t('Retry', 'আবার চেষ্টা করুন')}</button>}
    </p>}
  </div>;
}
