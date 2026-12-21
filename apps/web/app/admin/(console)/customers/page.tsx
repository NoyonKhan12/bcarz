import { consoleGet } from '../../console-server';
import { dhaka } from '../../format';

export const metadata = { title: 'Customers | bCarz console' };

type CustomerRow = {
  id: string; phone: string; fullName: string | null; email: string | null; verifiedBy: string;
  bookings: string; lastPickup: string | null;
};

export default async function CustomersPage({ searchParams }: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { q } = await searchParams;
  const rows = await consoleGet<CustomerRow[]>('customers' + (q ? '?q=' + encodeURIComponent(q) : ''));
  return <>
    <h1>Customers</h1>
    <p className="console-note">Phone-verified accounts. Demo identities stay separated from SMS identities.</p>
    <div className="filter-row">
      <form className="filter-search" action="/admin/customers" role="search" style={{ marginLeft: 0 }}>
        <input type="search" name="q" defaultValue={q ?? ''} placeholder="Phone or name" aria-label="Search customers" />
        <button className="action" type="submit">Search</button>
      </form>
    </div>
    {rows.length === 0 ? <div className="data-card"><p className="empty">No customers match this view.</p></div> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Customer</th><th>Phone</th><th>Email</th><th>Verified by</th>
          <th className="num">Bookings</th><th>Last pickup (Dhaka)</th>
        </tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id}>
            <td><a href={`/admin/customers/${row.id}`}><strong>{row.fullName ?? 'Unnamed'}</strong></a></td>
            <td className="mono">{row.phone}</td>
            <td>{row.email ?? <span className="muted">—</span>}</td>
            <td><span className={row.verifiedBy === 'sms' ? 'pill confirmed' : 'pill'}>{row.verifiedBy}</span></td>
            <td className="num">{row.bookings}</td>
            <td>{dhaka(row.lastPickup)}</td>
          </tr>)}
        </tbody>
      </table></div>}
  </>;
}
