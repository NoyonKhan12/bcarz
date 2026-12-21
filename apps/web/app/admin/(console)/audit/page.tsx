import { consoleGet } from '../../console-server';
import { dhaka, shortId } from '../../format';

export const metadata = { title: 'Audit log | bCarz console' };

type AuditEvent = {
  id: string; actorEmail: string; action: string; entity: string; entityId: string | null;
  detail: Record<string, unknown>; createdAt: string;
};

export default async function AuditPage({ searchParams }: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { entity } = await searchParams;
  const rows = await consoleGet<AuditEvent[]>('audit' + (entity ? `?entity=${encodeURIComponent(entity)}` : ''));
  const chip = (label: string, value?: string) => {
    const active = (value ?? undefined) === (entity ?? undefined);
    return <a className="chip" aria-current={active}
      href={'/admin/audit' + (value ? `?entity=${value}` : '')}>{label}</a>;
  };
  return <>
    <h1>Audit log</h1>
    <p className="console-note">Append-only record of every console mutation. Entries cannot be edited or deleted
      through the application.</p>
    <div className="filter-row">
      {chip('All')}
      {['booking', 'customer_inquiry', 'resource', 'service_rate', 'staff_user'].map(value => chip(value.replaceAll('_', ' '), value))}
    </div>
    {rows.length === 0 ? <div className="data-card"><p className="empty">No audit entries match this view.</p></div> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>When (Dhaka)</th><th>Actor</th><th>Action</th><th>Entity</th><th>Detail</th>
        </tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id}>
            <td>{dhaka(row.createdAt)}</td>
            <td>{row.actorEmail}</td>
            <td><strong>{row.action}</strong></td>
            <td>{row.entity.replaceAll('_', ' ')}{row.entityId && <><br />
              <span className="muted mono">{shortId(row.entityId)}…</span></>}</td>
            <td><details><summary className="muted">Detail</summary>
              <pre className="mono" style={{ maxWidth: '26rem', whiteSpace: 'pre-wrap' }}>{JSON.stringify(row.detail, null, 2)}</pre></details></td>
          </tr>)}
        </tbody>
      </table></div>}
  </>;
}
