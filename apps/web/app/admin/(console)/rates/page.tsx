import { ActionButton } from '../../console-client';
import { consoleGet, consoleSession } from '../../console-server';
import { advancePercent, taka } from '../../format';
import { RateForm } from './rate-form';

export const metadata = { title: 'Rates | bCarz console' };

type Rate = {
  id: string; service: string; pickup_zone: string; destination_zone: string; vehicleClass: string;
  version: number; totalPaisa: string; advanceBps: number; durationMinutes: number;
  turnaroundMinutes: number; cancellationMinutes: number; published: boolean;
};

type RatePage = { versions: Rate[]; total: number; page: number; pageCount: number };

const services = ['city', 'airport', 'interdistrict', 'return'];

export default async function RatesPage({ searchParams }: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { service, published, q, page } = await searchParams;
  const query = new URLSearchParams();
  if (service) query.set('service', service);
  if (published) query.set('published', published);
  if (q) query.set('q', q);
  if (page) query.set('page', page);
  const [session, rates] = await Promise.all([
    consoleSession(),
    consoleGet<RatePage>('rates' + (query.size ? '?' + query : '')),
  ]);
  const admin = session.role === 'ADMIN';
  const chip = (label: string, key: 'service' | 'published', value?: string) => {
    const active = (value ?? undefined) === (key === 'service' ? service : published);
    const next = new URLSearchParams();
    if (key === 'service' ? value : service) next.set('service', key === 'service' ? value! : service!);
    if (key === 'published' ? value : published) next.set('published', key === 'published' ? value! : published!);
    if (q) next.set('q', q);
    return <a className="chip" aria-current={active} href={'/admin/rates' + (next.size ? '?' + next : '')}>{label}</a>;
  };
  const pager = (target: number) => {
    const next = new URLSearchParams();
    if (service) next.set('service', service);
    if (published) next.set('published', published);
    if (q) next.set('q', q);
    next.set('page', String(target));
    return '/admin/rates?' + next;
  };

  return <>
    <h1>Rate cards</h1>
    <p className="console-note">{rates.total.toLocaleString('en-BD')} rate versions across{' '}
      {rates.pageCount.toLocaleString('en-BD')} page{rates.pageCount === 1 ? '' : 's'}. Each route keeps versioned
      fares; exactly one version is published per route. Publishing a version withdraws the previous live fare in the
      same transaction, and every customer quote freezes the version it used.</p>
    {admin ? <RateForm /> : <p className="console-note">Rate changes need an administrator account; the list is read-only.</p>}
    <div className="filter-row">
      {chip('All services', 'service')}
      {services.map(value => chip(value, 'service', value))}
      <span className="muted" aria-hidden="true">·</span>
      {chip('Any state', 'published')}
      {chip('Live', 'published', 'true')}
      {chip('Draft', 'published', 'false')}
      <form className="filter-search" action="/admin/rates" role="search">
        {service && <input type="hidden" name="service" value={service} />}
        {published && <input type="hidden" name="published" value={published} />}
        <input type="search" name="q" defaultValue={q ?? ''} placeholder="Zone or vehicle class" aria-label="Search rates" />
        <button className="action" type="submit">Search</button>
      </form>
    </div>
    {rates.versions.length === 0 ? <div className="data-card"><p className="empty">No rate versions match this view.</p></div> :
      <div className="data-card"><table className="data-table">
        <thead><tr>
          <th>Route</th><th>Class</th><th className="num">Version</th><th className="num">Total</th>
          <th className="num">Advance</th><th className="num">Duration + turnaround</th>
          <th className="num">Cancellation cutoff</th><th>State</th>{admin && <th>Actions</th>}
        </tr></thead>
        <tbody>
          {rates.versions.map(row => <tr key={row.id}>
            <td>{row.service}<br /><span className="muted">{row.pickup_zone} → {row.destination_zone}</span></td>
            <td>{row.vehicleClass}</td>
            <td className="num">{row.version}</td>
            <td className="num">{taka(row.totalPaisa)}</td>
            <td className="num">{advancePercent(row.advanceBps)}</td>
            <td className="num">{row.durationMinutes} + {row.turnaroundMinutes} min</td>
            <td className="num">{row.cancellationMinutes} min before</td>
            <td><span className={row.published ? 'pill confirmed' : 'pill'}>{row.published ? 'live' : 'draft'}</span></td>
            {admin && <td><span className="actions">
              {!row.published && <ActionButton path={`ops/rates/${row.id}/publication`}
                label="Publish" tone="primary" confirm={`Publish version ${row.version} for ${row.service} ${row.pickup_zone} → ${row.destination_zone} (${row.vehicleClass})? The current live fare is withdrawn.`} />}
              {row.published && <ActionButton path={`ops/rates/${row.id}/withdrawal`}
                label="Withdraw" tone="danger" confirm={`Withdraw the live fare for ${row.service} ${row.pickup_zone} → ${row.destination_zone} (${row.vehicleClass})? Customers will see no offer for this route until another version is published.`} />}
            </span></td>}
          </tr>)}
        </tbody>
      </table></div>}
    <div className="filter-row">
      {rates.page > 1 ? <a className="chip" href={pager(rates.page - 1)}>← Previous</a> : <span />}
      <span className="muted" style={{ margin: '0 auto', fontSize: '.8rem', fontWeight: 650 }}>
        Page {rates.page} of {rates.pageCount.toLocaleString('en-BD')}
      </span>
      {rates.page < rates.pageCount ? <a className="chip" href={pager(rates.page + 1)}>Next →</a> : <span />}
    </div>
  </>;
}
