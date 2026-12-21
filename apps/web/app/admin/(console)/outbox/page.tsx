import { consoleGet } from '../../console-server';
import { dhaka } from '../../format';

export const metadata = { title: 'Outbox | bCarz console' };

type OutboxEvent = {
  id: string; eventKey: string; eventType: string; payload: Record<string, unknown>; dueAt: string;
  leaseUntil: string | null; attempts: number; completedAt: string | null; failedAt: string | null;
};

const states = ['pending', 'failed', 'completed'];

export default async function OutboxPage({ searchParams }: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { state } = await searchParams;
  const rows = await consoleGet<OutboxEvent[]>('outbox' + (state ? `?state=${state}` : ''));
  const chip = (label: string, value?: string) => {
    const active = (value ?? undefined) === (state ?? undefined);
    return <a className="chip" aria-current={active}
      href={'/admin/outbox' + (value ? '?state=' + value : '')}>{label}</a>;
  };
  return <>
    <h1>Outbox</h1>
    <p className="console-note">Durable notification and delivery work persisted with business changes. Delivery is
      at-least-once; failures stay visible until a worker completes them.</p>
    <div className="filter-row">
      {chip('All')}
      {states.map(value => chip(value[0].toUpperCase() + value.slice(1), value))}
    </div>
    {rows.length === 0 ? <div className="data-card"><p className="empty">No outbox events match this view.</p></div> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Event</th><th>Due (Dhaka)</th><th className="num">Attempts</th><th>Lease</th><th>Completed (Dhaka)</th><th>Failed (Dhaka)</th><th>Payload</th>
        </tr></thead>
        <tbody>
          {rows.map(row => <tr key={row.id}>
            <td>{row.eventType}<br /><span className="muted mono">{row.eventKey}</span></td>
            <td>{dhaka(row.dueAt)}</td>
            <td className="num">{row.attempts}</td>
            <td>{row.leaseUntil ? <span className="pill held">leased</span> : <span className="muted">—</span>}</td>
            <td>{dhaka(row.completedAt)}</td>
            <td>{row.failedAt && <span className="pill review-late">{dhaka(row.failedAt)}</span>}</td>
            <td><details><summary className="muted">Payload</summary>
              <pre className="mono" style={{ maxWidth: '26rem', whiteSpace: 'pre-wrap' }}>{JSON.stringify(row.payload, null, 2)}</pre></details></td>
          </tr>)}
        </tbody>
      </table></div>}
  </>;
}
