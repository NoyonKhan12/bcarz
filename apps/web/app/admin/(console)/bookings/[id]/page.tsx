import { notFound } from 'next/navigation';
import { ActionButton } from '../../../console-client';
import { consoleGet } from '../../../console-server';
import { bookingServiceLabel, dhaka, shortId, statusClass, statusLabel, taka } from '../../../format';
import { RefundForm } from './refund-form';

export const metadata = { title: 'Booking | bCarz console' };

type Location = { address?: string; regionName?: { en?: string; bn?: string }; pin?: { lat: number; lng: number } } | null;

type Booking = {
  id: string; booking_code: string; status: string; expires_at: string;
  customer_id: string; customer_name: string | null; customer_phone: string;
  service: string; vehicle_class: string; pickup_zone: string; destination_zone: string;
  pickup_at: string; cancellation_at: string; return_at: string | null;
  pickup_location: Location; dropoff_location: Location;
  total_paisa: string | null; advance_paisa: string | null; paid_paisa: string | null; refunded_paisa: string | null;
  reservations: { resource_type: string; resource_id: string; occupied_window: [string, string]; vehicle_class: string | null; enabled: boolean | null }[];
  obligations: { id: string; purpose: string; amount_paisa: string; currency: string; attempt_id: string | null;
    provider?: string; transactionRef?: string | null; checkout_url?: string | null; nextCheckAt?: string | null }[];
  collections: { id: string; disposition: string; provider: string; amount_paisa: string; currency: string;
    validation_id: string; bank_transaction_id: string; recordedAt: string;
    refunds: { id: string; amountPaisa: string; state: string; reason: string }[] }[];
  demoPayment: { amount_paisa: string; createdAt: string; refunded_paisa: string | null; refundedAt: string | null } | null;
};

type Assignment = {
  id: string; resourceId: string; state: string; offeredAt: string; respondedAt: string | null;
  driverName: string | null; driverPhone: string | null;
};
type TripEvent = {
  id: string; eventType: string; occurredAt: string; odometer: number | null; severity: string | null;
  notes: string | null; driverName: string | null; resolvedAt: string | null; resolvedBy: string | null;
};

const uuidPattern = /^[a-f0-9-]{36}$/i;

export default async function BookingDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  const booking = await consoleGet<Booking>('bookings/' + id).catch(() => null);
  if (!booking) notFound();
  const assignments = await consoleGet<Assignment[]>(`bookings/${id}/assignments`).catch(() => []);
  const tripEvents = await consoleGet<TripEvent[]>(`bookings/${id}/trip-events`).catch(() => []);

  const stop = (label: string, location: Location) => <div className="detail-card">
    <h3>{label}</h3>
    <dl>
      <dt>Address</dt><dd>{location?.address ?? '—'}</dd>
      {location?.regionName?.en && <><dt>Region</dt><dd>{location.regionName.en}</dd></>}
      {location?.pin && <><dt>Pin</dt><dd className="mono">{location.pin.lat.toFixed(5)}, {location.pin.lng.toFixed(5)}</dd></>}
    </dl>
  </div>;

  const cancellable = booking.status === 'HELD' || booking.status === 'EXPIRED';

  return <>
    <h1>{booking.booking_code} <span className={statusClass(booking.status)}>{statusLabel(booking.status)}</span></h1>
    <div className="detail-grid">
      <div className="detail-card">
        <h3>Trip</h3>
        <dl>
          <dt>Service</dt><dd>{bookingServiceLabel(booking.service, booking.destination_zone)} · {booking.vehicle_class}</dd>
          <dt>Route</dt><dd>{booking.pickup_zone} → {booking.destination_zone}{booking.return_at && ` → ${booking.pickup_zone}`}</dd>
          <dt>Pickup (Dhaka)</dt><dd>{dhaka(booking.pickup_at)}</dd>
          {booking.return_at && <><dt>Return departure (Dhaka)</dt><dd>{dhaka(booking.return_at)}</dd></>}
          <dt>Cancellation deadline</dt><dd>{dhaka(booking.cancellation_at)}</dd>
        </dl>
      </div>
      <div className="detail-card">
        <h3>Customer</h3>
        <dl>
          <dt>Name</dt><dd>{booking.customer_name ?? '—'}</dd>
          <dt>Phone</dt><dd className="mono">{booking.customer_phone}</dd>
          <dt>Profile</dt><dd><a href={`/admin/customers/${booking.customer_id}`}>{shortId(booking.customer_id)} →</a></dd>
        </dl>
      </div>
      <div className="detail-card">
        <h3>Fare</h3>
        <dl>
          <dt>Total</dt><dd>{taka(booking.total_paisa)}</dd>
          {booking.total_paisa && <><dt>Advance due</dt><dd>{taka(booking.advance_paisa)}</dd></>}
          <dt>Advance paid</dt><dd>{taka(booking.paid_paisa)}</dd>
          {booking.refunded_paisa && <><dt>Refunded</dt><dd>{taka(booking.refunded_paisa)}</dd></>}
        </dl>
      </div>
      {stop('Pickup', booking.pickup_location)}
      {stop('Drop-off', booking.dropoff_location)}
    </div>

    <h2>Reservations</h2>
    {booking.reservations.length === 0 ? <p className="console-note">No active resource reservations.</p> :
      <div className="data-card"><table className="data-table">
        <thead><tr><th>Type</th><th>Resource</th><th>Window (Dhaka)</th><th>Fleet state</th></tr></thead>
        <tbody>
          {booking.reservations.map(row => <tr key={row.resource_type + row.resource_id}>
            <td>{row.resource_type}</td>
            <td className="mono">{shortId(row.resource_id)}…</td>
            <td>{dhaka(row.occupied_window[0])} → {dhaka(row.occupied_window[1])}</td>
            <td>{row.enabled === null ? <span className="muted">unlisted</span>
              : <span className={row.enabled ? 'pill on' : 'pill off'}>{row.enabled ? 'enabled' : 'disabled'}</span>}</td>
          </tr>)}
        </tbody>
      </table></div>}

    <h2>Payments</h2>
    {booking.obligations.length === 0 && !booking.demoPayment ? <p className="console-note">No payment obligations recorded.</p> : <>
      {booking.obligations.length > 0 && <div className="data-card"><table className="data-table">
        <thead><tr><th>Obligation</th><th className="num">Amount</th><th>Attempt</th><th>Next check (Dhaka)</th></tr></thead>
        <tbody>
          {booking.obligations.map(row => <tr key={row.id}>
            <td>{row.purpose}</td>
            <td className="num">{taka(row.amount_paisa)} {row.currency}</td>
            <td>{row.attempt_id ? <>
              {row.provider} · <span className="mono">{row.transactionRef}</span>
              {row.checkout_url && <><br /><span className="muted">hosted session opened</span></>}
            </> : <span className="muted">no attempt</span>}</td>
            <td>{dhaka(row.nextCheckAt)}</td>
          </tr>)}
        </tbody>
      </table></div>}
      {booking.collections.length > 0 && <div className="data-card"><table className="data-table">
        <thead><tr><th>Collection</th><th className="num">Amount</th><th>Reference</th><th>Recorded (Dhaka)</th><th>Refund</th></tr></thead>
        <tbody>
          {booking.collections.map(row => <tr key={row.validation_id}>
            <td><span className={statusClass(row.disposition)}>{statusLabel(row.disposition)}</span></td>
            <td className="num">{taka(row.amount_paisa)} {row.currency}</td>
            <td className="mono">{row.bank_transaction_id}</td>
            <td>{dhaka(row.recordedAt)}</td>
            <td>{row.disposition === 'APPLIED' && <RefundForm collectionId={row.id} refunds={row.refunds} />}</td>
          </tr>)}
        </tbody>
      </table></div>}
      {booking.demoPayment && <div className="data-card"><table className="data-table">
        <thead><tr><th>Demo payment</th><th className="num">Amount</th><th>Recorded (Dhaka)</th><th>Refunded (Dhaka)</th></tr></thead>
        <tbody><tr>
          <td><span className={booking.demoPayment.refunded_paisa ? 'pill cancelled' : 'pill applied'}>
            {booking.demoPayment.refunded_paisa ? 'Refunded' : 'Simulated'}</span></td>
          <td className="num">{taka(booking.demoPayment.amount_paisa)}</td>
          <td>{dhaka(booking.demoPayment.createdAt)}</td>
          <td>{dhaka(booking.demoPayment.refundedAt)}</td>
        </tr></tbody>
      </table></div>}
    </>}

    <h2>Dispatch</h2>
    {assignments.length === 0 ? <p className="console-note">No driver has been offered this booking yet.</p> :
      <div className="data-card"><table className="data-table">
        <thead><tr><th>Driver</th><th>State</th><th>Offered (Dhaka)</th><th>Responded (Dhaka)</th></tr></thead>
        <tbody>
          {assignments.map(row => <tr key={row.id}>
            <td>{row.driverName ?? <span className="muted mono">{shortId(row.resourceId)}…</span>}
              {row.driverPhone && <><br /><span className="muted mono">{row.driverPhone}</span></>}</td>
            <td><span className={statusClass(row.state)}>{row.state}</span></td>
            <td>{dhaka(row.offeredAt)}</td>
            <td>{row.respondedAt ? dhaka(row.respondedAt) : '—'}</td>
          </tr>)}
        </tbody>
      </table></div>}
    <div className="console-page-actions">
      <ActionButton path={`ops/bookings/${booking.id}/assignments`} label="Assign / reassign driver" busyLabel="Assigning…"
        confirm="Release the current driver reservation (if any) and auto-pick an available replacement for this booking's window?" />
    </div>

    {tripEvents.length > 0 && <>
      <h2>Trip events</h2>
      <div className="data-card"><table className="data-table">
        <thead><tr><th>Event</th><th>Driver</th><th>Occurred (Dhaka)</th><th>Odometer</th><th>Notes</th><th>Incident</th></tr></thead>
        <tbody>
          {tripEvents.map(row => <tr key={row.id}>
            <td>{row.eventType}{row.severity && ` (${row.severity})`}</td>
            <td>{row.driverName ?? '—'}</td>
            <td>{dhaka(row.occurredAt)}</td>
            <td className="num">{row.odometer ?? '—'}</td>
            <td>{row.notes ?? '—'}</td>
            <td>{row.eventType !== 'INCIDENT' ? '—' : row.resolvedAt
              ? <span className="pill applied">Resolved by {row.resolvedBy ?? 'staff'} · {dhaka(row.resolvedAt)}</span>
              : <ActionButton path={`ops/bookings/${booking.id}/trip-events/${row.id}/resolution`}
                  label="Mark resolved" busyLabel="Resolving…" confirm="Mark this incident as resolved?" />}</td>
          </tr>)}
        </tbody>
      </table></div>
    </>}

    <h2>Operations</h2>
    <p className="console-note">Cancelling a held booking releases its vehicle and driver immediately. A confirmed booking
      can only be cancelled while its snapshot cancellation deadline and the demo refund path allow it.</p>
    <div className="console-page-actions">
      <ActionButton path={`ops/bookings/${booking.id}/cancellation`}
        label="Cancel booking" busyLabel="Cancelling…" tone="danger"
        confirm={`Cancel ${booking.booking_code}? This releases the reserved vehicle and driver.`} />
    </div>
    {booking.status === 'CANCELLED'
      ? <p className="console-note">This booking is already cancelled.</p>
      : !cancellable && <p className="console-note">This booking is {statusLabel(booking.status).toLowerCase()};
        the cancel action applies the snapshot policy and may refuse the request.</p>}
  </>;
}
