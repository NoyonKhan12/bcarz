import { ActionButton } from '../../console-client';
import { consoleGet } from '../../console-server';
import { dhaka, statusClass, statusLabel } from '../../format';

export const metadata = { title: 'Inquiries | bCarz console' };

type Inquiry = {
  id: string; kind: string; subject: string; organization: string | null; message: string; status: string;
  createdAt: string; customer_phone: string; customer_name: string | null;
};

export default async function InquiriesPage({ searchParams }: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { status, before } = await searchParams;
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (before) query.set('before', before);
  const rows = await consoleGet<Inquiry[]>('inquiries' + (query.size ? '?' + query : ''));
  const chip = (label: string, value?: string) => {
    const active = (value ?? undefined) === (status ?? undefined);
    return <a className="chip" aria-current={active}
      href={'/admin/inquiries' + (value ? '?status=' + value : '')}>{label}</a>;
  };

  return <>
    <h1>Customer inquiries</h1>
    <div className="filter-row">
      {chip('All')}
      {['PENDING', 'CLOSED'].map(value => chip(statusLabel(value), value))}
    </div>
    {rows.length === 0 ? <div className="data-card"><p className="empty">No inquiries match this view.</p></div> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Kind</th><th>Subject</th><th>Customer</th><th>Received (Dhaka)</th><th>Status</th><th>Actions</th>
        </tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id}>
            <td>{row.kind === 'business' ? <>Business{row.organization && <><br />
              <span className="muted">{row.organization}</span></>}</> : 'Support'}</td>
            <td>{row.subject}<details><summary className="muted">Message</summary>
              <p style={{ maxWidth: '28rem', whiteSpace: 'pre-wrap' }}>{row.message}</p></details></td>
            <td>{row.customer_name ?? <span className="muted">unnamed</span>}<br />
              <span className="muted mono">{row.customer_phone}</span></td>
            <td>{dhaka(row.createdAt)}</td>
            <td><span className={statusClass(row.status)}>{statusLabel(row.status)}</span></td>
            <td><span className="actions">
              {row.status === 'PENDING' && <ActionButton path={`ops/inquiries/${row.id}/closure`}
                label="Close" tone="primary" />}
            </span></td>
          </tr>)}
        </tbody>
      </table></div>}
    {rows.length === 25 && (() => {
      const next = new URLSearchParams();
      if (status) next.set('status', status);
      next.set('before', rows[rows.length - 1].id);
      return <p className="console-page-actions"><a className="chip" href={`/admin/inquiries?${next}`}>Older inquiries →</a></p>;
    })()}
  </>;
}
