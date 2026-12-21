import { notFound } from 'next/navigation';
import { consoleGet } from '../../../console-server';
import { dhaka, statusClass, statusLabel, taka } from '../../../format';

export const metadata = { title: 'Customer | bCarz console' };

type Customer = {
  id: string; phone: string; fullName: string | null; email: string | null; verifiedBy: string; profileRequired: boolean;
  addresses: { id: string; label: string; address: string; createdAt: string }[];
  bookings: {
    id: string; booking_code: string; status: string; service: string; vehicle_class: string;
    pickup_zone: string; destination_zone: string; pickup_at: string;
    total_paisa: string | null; paid_paisa: string | null;
  }[];
};

const uuidPattern = /^[a-f0-9-]{36}$/i;

export default async function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidPattern.test(id)) notFound();
  const customer = await consoleGet<Customer>('customers/' + id).catch(() => null);
  if (!customer) notFound();
  return <>
    <h1>{customer.fullName ?? 'Unnamed customer'}</h1>
    <div className="detail-grid">
      <div className="detail-card">
        <h3>Profile</h3>
        <dl>
          <dt>Phone</dt><dd className="mono">{customer.phone}</dd>
          <dt>Email</dt><dd>{customer.email ?? '—'}</dd>
          <dt>Verified by</dt><dd><span className={customer.verifiedBy === 'sms' ? 'pill confirmed' : 'pill'}>{customer.verifiedBy}</span></dd>
          {customer.profileRequired && <><dt>Onboarding</dt><dd>Profile completion pending</dd></>}
        </dl>
      </div>
      <div className="detail-card">
        <h3>Saved addresses</h3>
        {customer.addresses.length === 0 ? <p className="muted">None saved.</p> : <dl>
          {customer.addresses.map(address => <span key={address.id}>
            <dt>{address.label}</dt><dd>{address.address}</dd>
          </span>)}
        </dl>}
      </div>
    </div>
    <h2>Bookings</h2>
    {customer.bookings.length === 0 ? <p className="console-note">No bookings for this customer.</p> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Booking</th><th>Status</th><th>Trip</th><th>Pickup (Dhaka)</th>
          <th className="num">Total</th><th className="num">Paid</th>
        </tr></thead>
        <tbody>
          {customer.bookings.map(row => <tr key={row.id}>
            <td><a href={`/admin/bookings/${row.id}`}><strong>{row.booking_code}</strong></a></td>
            <td><span className={statusClass(row.status)}>{statusLabel(row.status)}</span></td>
            <td>{row.service} · {row.vehicle_class}<br /><span className="muted">{row.pickup_zone} → {row.destination_zone}</span></td>
            <td>{dhaka(row.pickup_at)}</td>
            <td className="num">{taka(row.total_paisa)}</td>
            <td className="num">{taka(row.paid_paisa)}</td>
          </tr>)}
        </tbody>
      </table></div>}
  </>;
}
