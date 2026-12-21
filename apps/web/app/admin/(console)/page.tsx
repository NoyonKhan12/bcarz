import type { ReactNode } from 'react';
import { CountUp } from '../console-client';
import { AreaChart } from '../charts-client';
import { ChartCard, ColumnChart, Meter, Sparkline, TableTwin } from '../charts';
import { consoleGet } from '../console-server';
import { icons, Icon } from '../icons';
import { compactTaka, dayLabel, taka, trendOf } from '../format';

export const metadata = { title: 'Overview | bCarz console' };

type Metrics = {
  series: { day: string; created: number; cancelled: number }[];
  revenue: { day: string; paisa: string }[];
  totals: {
    created7d: number; createdPrior7d: number; cancelled7d: number; cancelledPrior7d: number;
    collected30d: string; collectedPrior30d: string; avgFare30d: string;
    checkoutCompletionPct: number | null; utilizationPct: number;
    vehiclesEnabled: number; vehiclesTotal: number;
    expiringHolds: number; activeHolds: number; pickupsNext24h: number;
  };
};

const deltaArrow = { up: '▲', down: '▼', flat: '·' } as const;

function Tile({ icon, label, value, sub, trend, trendNote, spark, href, attention }: {
  icon: string; label: string; value: ReactNode; sub?: string;
  trend?: ReturnType<typeof trendOf>; trendNote?: string; spark?: ReactNode;
  href?: string; attention?: boolean;
}) {
  const body = <>
    <div className="stat-top">
      <span className="stat-icon"><Icon d={icon} /></span>
      <span className="stat-label">{label}</span>
    </div>
    <div className="stat-value">{value}</div>
    <div className="stat-foot">
      {trend && <span className={`delta ${trend.tone}`}>
        {trend.text !== 'new' && `${deltaArrow[trend.tone]} `}{trend.text}{trendNote && <span className="muted" style={{ fontWeight: 550 }}> · {trendNote}</span>}
      </span>}
      {spark}
    </div>
    {sub && <span className="stat-sub">{sub}</span>}
  </>;
  return <div className={`stat${attention ? ' attention' : ''}${spark ? ' spark' : ''}`}>
    {href ? <a href={href}>{body}</a> : body}
  </div>;
}

export default async function OverviewPage() {
  const [metrics, stats] = await Promise.all([
    consoleGet<Metrics>('metrics'),
    consoleGet<Record<string, number>>('overview'),
  ]);
  const t = metrics.totals;

  const dayPoints = metrics.series.map(row => {
    const { label, full } = dayLabel(row.day);
    return { label, full, value: row.created };
  });
  const revenuePoints = metrics.revenue.map(row => {
    const { label, full } = dayLabel(row.day);
    return { label, full, value: Number(row.paisa) };
  });
  const bookingsSpark = metrics.series.slice(-12).map(row => row.created);
  const revenueSpark = metrics.revenue.slice(-12).map(row => Number(row.paisa));
  const cancellationRate = t.created7d > 0 ? Math.round(t.cancelled7d / t.created7d * 100) : null;
  const cancellationTrend = trendOf(t.cancelled7d, t.cancelledPrior7d, true);

  const queue = [
    { label: 'Payments for finance review', count: stats.payment_review, href: '/admin/payments', tone: 'bad' as const },
    { label: 'Failed outbox jobs', count: stats.outbox_failed, href: '/admin/outbox?state=failed', tone: 'bad' as const },
    { label: 'Holds expiring within an hour', count: t.expiringHolds, href: '/admin/bookings?status=HELD', tone: 'warn' as const },
    { label: 'Open inquiries', count: stats.open_inquiries, href: '/admin/inquiries?status=PENDING', tone: 'info' as const },
  ];
  const queueTone: Record<string, string> = { bad: 'review-late', warn: 'held', info: 'in-progress' };
  const visibleQueue = queue.filter(row => row.count > 0);

  const pilot = [
    { name: 'Vehicle utilization', value: `${t.utilizationPct}%`, note: `Reserved vehicle-hours vs fleet capacity, last 7 days · ${t.vehiclesEnabled}/${t.vehiclesTotal} vehicles enabled` },
    { name: 'Checkout completion', value: t.checkoutCompletionPct === null ? null : `${t.checkoutCompletionPct}%`, note: 'Verified collections per payment obligation, 30 days' },
    { name: 'Cancellation rate', value: cancellationRate === null ? null : `${cancellationRate}%`, note: `Cancelled vs created bookings, last 7 days (${t.cancelled7d}/${t.created7d})` },
    { name: 'Average fare', value: Number(t.avgFare30d) > 0 ? compactTaka(t.avgFare30d) : null, note: 'Mean booked trip total, 30 days' },
    { name: 'On-time pickups', value: null, note: 'Needs trip arrival and start events from dispatch' },
    { name: 'Search-to-quote conversion', value: null, note: 'Needs availability search event logging' },
    { name: 'Refund turnaround', value: null, note: 'Arrives with the refunds flow' },
    { name: 'Settlement exceptions', value: null, note: 'Needs live gateway settlement feeds' },
  ];

  return <>
    <div className="page-head">
      <h1>Overview</h1>
      <p className="page-sub">Live operational picture · times in Asia/Dhaka</p>
    </div>

    <div className="stat-grid">
      <Tile icon={icons.ticket} label="Bookings · 7d" value={<CountUp value={t.created7d} />}
        trend={trendOf(t.created7d, t.createdPrior7d)} trendNote="vs prior 7d"
        spark={<Sparkline values={bookingsSpark} />} href="/admin/bookings" />
      <Tile icon={icons.wallet} label="Collected · 30d" value={compactTaka(t.collected30d)}
        trend={trendOf(Number(t.collected30d), Number(t.collectedPrior30d))} trendNote="vs prior 30d"
        spark={<Sparkline values={revenueSpark} />} href="/admin/payments" />
      <Tile icon={icons.clock} label="Pickups · 24h" value={<CountUp value={t.pickupsNext24h} />}
        sub={`${t.activeHolds} active holds now`} href="/admin/bookings?status=CONFIRMED" />
      <Tile icon={icons.alert} label="Payments for review" value={<CountUp value={stats.payment_review} />}
        sub="flagged collections awaiting finance" attention={stats.payment_review > 0} href="/admin/payments" />
    </div>

    <div className="chart-grid">
      <ChartCard title="Bookings" note="Daily creations · last 14 days"
        table={<TableTwin head={['Day', 'Created', 'Cancelled']}
          rows={metrics.series.map(row => [dayLabel(row.day).full, row.created, row.cancelled])} />}>
        <ColumnChart points={dayPoints} formatValue={value => `${Math.round(value)}`} />
      </ChartCard>
      <ChartCard title="Advance collected" note="Verified collections · last 14 days"
        table={<TableTwin head={['Day', 'Collected']}
          rows={metrics.revenue.map(row => [dayLabel(row.day).full, taka(row.paisa)])} />}>
        <AreaChart points={revenuePoints} format="taka" />
      </ChartCard>
    </div>

    <div className="duo-grid">
      <section className="card card-pad">
        <div className="section-head">
          <h2>Fleet & quality</h2>
          <p>Live capacity and fare health</p>
        </div>
        <div style={{ display: 'grid', gap: '.9rem' }}>
          <div>
            <div className="stat-foot" style={{ marginBottom: '.3rem' }}>
              <span className="stat-label"><Icon d={icons.car} /> Vehicle utilization</span>
              <span className="stat-sub">{t.utilizationPct}%</span>
            </div>
            <Meter pct={t.utilizationPct} />
            <span className="stat-sub">Reserved vehicle-hours vs capacity, last 7 days · {t.vehiclesEnabled}/{t.vehiclesTotal} vehicles enabled</span>
          </div>
          <div>
            <div className="stat-foot" style={{ marginBottom: '.3rem' }}>
              <span className="stat-label"><Icon d={icons.gauge} /> Checkout completion</span>
              <span className="stat-sub">{t.checkoutCompletionPct === null ? '—' : `${t.checkoutCompletionPct}%`}</span>
            </div>
            <Meter pct={t.checkoutCompletionPct ?? 0} />
            <span className="stat-sub">Verified collections per obligation, 30 days{t.checkoutCompletionPct === null ? ' · no obligations recorded' : ''}</span>
          </div>
          <div className="stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(8rem, 1fr))', gap: '.6rem' }}>
            <div className="stat">
              <span className="stat-label">Cancellation rate</span>
              <div className="stat-foot">
                <span className="stat-value" style={{ fontSize: '1.15rem' }}>{cancellationRate === null ? '—' : `${cancellationRate}%`}</span>
                <span className={`delta ${cancellationTrend.tone}`}>{deltaArrow[cancellationTrend.tone]} {cancellationTrend.text}</span>
              </div>
              <span className="stat-sub">last 7 days</span>
            </div>
            <div className="stat">
              <span className="stat-label">Average fare</span>
              <span className="stat-value" style={{ fontSize: '1.15rem' }}>{Number(t.avgFare30d) > 0 ? compactTaka(t.avgFare30d) : '—'}</span>
              <span className="stat-sub">booked trips · 30 days</span>
            </div>
            <div className="stat">
              <span className="stat-label">Fleet ready</span>
              <span className="stat-value" style={{ fontSize: '1.15rem' }}>{t.vehiclesEnabled}<span className="muted">/{t.vehiclesTotal}</span></span>
              <span className="stat-sub">{stats.fleet_enabled + stats.fleet_disabled} resources incl. drivers</span>
            </div>
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="section-head">
          <h2>Needs attention</h2>
          <p>Queues waiting on a person</p>
        </div>
        {visibleQueue.length === 0 ? <p className="empty" style={{ padding: '1.2rem' }}>Everything is clear — no queues need action.</p> :
          <div style={{ display: 'grid' }}>
            {visibleQueue.map(row => <a key={row.label} href={row.href}
              style={{ display: 'flex', alignItems: 'center', gap: '.6rem', padding: '.55rem .2rem', borderBottom: '1px solid var(--line-2)' }}>
              <span className={`pill ${queueTone[row.tone]}`} style={{ minWidth: '2.1rem', justifyContent: 'center' }}>{row.count}</span>
              <span style={{ flex: 1, fontSize: '.86rem', fontWeight: 600 }}>{row.label}</span>
              <span className="muted" aria-hidden="true">→</span>
            </a>)}
          </div>}
        <p className="console-note" style={{ marginTop: '.8rem' }}>Outbox jobs due: {stats.outbox_due} · fleet disabled: {stats.fleet_disabled} · completed trips: {stats.completed}</p>
      </section>
    </div>

    <section className="card card-pad">
      <div className="section-head">
        <h2>Pilot metrics</h2>
        <p>Tracked during the pilot per the architecture guide — live ones update with operations, the rest unlock as instrumentation lands</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(20rem, 1fr))', gap: '0 2rem' }}>
        {pilot.map(row => <div key={row.name} style={{ display: 'flex', gap: '.9rem', alignItems: 'center', padding: '.55rem 0', borderBottom: '1px solid var(--line-2)' }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: '.85rem', fontWeight: 700 }}>{row.name}</span>
            <span className="stat-sub">{row.note}</span>
          </span>
          {row.value !== null
            ? <span className="stat-value" style={{ fontSize: '1.05rem', whiteSpace: 'nowrap' }}>{row.value}</span>
            : <span className="pill" style={{ background: 'var(--surface-2)', color: 'var(--ink-3)', flex: '0 0 auto' }}>awaiting instrumentation</span>}
        </div>)}
      </div>
    </section>
  </>;
}
