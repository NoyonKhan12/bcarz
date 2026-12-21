import { consoleGet } from '../../console-server';
import { bookingServiceLabel, dhaka, statusClass, statusLabel, taka } from '../../format';

export const metadata = { title: 'Bookings | bCarz console' };

type BookingRow = {
  id: string; booking_code: string; status: string; customer_name: string | null; customer_phone: string;
  service: string; vehicle_class: string; pickup_zone: string; destination_zone: string;
  pickup_at: string; total_paisa: string | null; paid_paisa: string | null; payment_review: boolean;
};

const statusFilters = ['HELD', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW'];

export default async function BookingsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { status, q, before } = await searchParams;
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (q) query.set('q', q);
  if (before) query.set('before', before);
  const rows = await consoleGet<BookingRow[]>('bookings' + (query.size ? '?' + query : ''));

  const chip = (label: string, value?: string) => {
    const active = (value ?? undefined) === (status ?? undefined);
    const href = '/admin/bookings' + (value ? '?status=' + value : q ? '?q=' + encodeURIComponent(q) : '');
    return <a className="chip" aria-current={active} href={href}>{label}</a>;
  };

  return <>
    <h1>Bookings</h1>
    <div className="filter-row">
      {chip('All')}
      {statusFilters.map(value => chip(statusLabel(value), value))}
      <form className="filter-search" action="/admin/bookings" role="search">
        {status && <input type="hidden" name="status" value={status} />}
        <input type="search" name="q" defaultValue={q ?? ''} placeholder="BC-number or phone" aria-label="Search bookings" />
        <button className="action" type="submit">Search</button>
      </form>
    </div>
    {rows.length === 0 ? <div className="data-card"><p className="empty">No bookings match this view.</p></div> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Booking</th><th>Status</th><th>Customer</th><th>Trip</th><th>Pickup (Dhaka)</th>
          <th className="num">Total</th><th className="num">Paid</th>
        </tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id}>
            <td><a href={`/admin/bookings/${row.id}`}><strong>{row.booking_code}</strong></a>
              {row.payment_review && <> <span className="pill review-amount">review</span></>}</td>
            <td><span className={statusClass(row.status)}>{statusLabel(row.status)}</span></td>
            <td>{row.customer_name ?? <span className="muted">unnamed</span>}<br />
              <span className="muted mono">{row.customer_phone}</span></td>
            <td>{bookingServiceLabel(row.service, row.destination_zone)} · {row.vehicle_class}<br />
              <span className="muted">{row.pickup_zone} → {row.destination_zone}</span></td>
            <td>{dhaka(row.pickup_at)}</td>
            <td className="num">{taka(row.total_paisa)}</td>
            <td className="num">{taka(row.paid_paisa)}</td>
          </tr>)}
        </tbody>
      </table></div>}
    {rows.length === 25 && (() => {
      const next = new URLSearchParams();
      if (status) next.set('status', status);
      if (q) next.set('q', q);
      next.set('before', rows[rows.length - 1].id);
      return <p className="console-page-actions"><a className="chip" href={`/admin/bookings?${next}`}>Older bookings →</a></p>;
    })()}
  </>;
}
