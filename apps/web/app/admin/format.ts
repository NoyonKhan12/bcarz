import { airportDirectionForDestination, airportTransferLabels } from '../booking-labels';

const dhakaFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' });

export function bookingServiceLabel(service: string, destination: string) {
  if (service === 'return') return 'Round trip';
  if (service === 'airport') return 'One way · ' + airportTransferLabels[airportDirectionForDestination(destination)].en;
  if (service === 'interdistrict') return 'One way · Inter city';
  return 'One way · ' + service;
}

/** Renders integer paisa as BDT, mirroring the customer app's money() helper. */
export function taka(paisa: string | null | undefined) {
  if (!paisa) return '—';
  const value = BigInt(paisa);
  const fraction = new Intl.NumberFormat('en-BD', { minimumIntegerDigits: 2 }).format(value % 100n);
  return new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT', minimumFractionDigits: 2 })
    .formatToParts(value / 100n).map(part => part.type === 'fraction' ? fraction : part.value).join('');
}

export function dhaka(value: Date | string | null | undefined) {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.valueOf()) ? '—' : dhakaFormat.format(date);
}

export function advancePercent(bps: number) {
  return (bps / 100).toFixed(bps % 100 ? 2 : 0) + '%';
}

/** Compact BDT for tiles and chart ticks: crore, lakh, then a comma-grouped figure. */
export function compactTaka(paisa: string | number) {
  const takaAmount = (typeof paisa === 'string' ? BigInt(paisa) : BigInt(Math.round(paisa))) / 100n;
  const value = Number(takaAmount);
  if (value >= 1e7) return `৳${(value / 1e7).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (value >= 1e5) return `৳${(value / 1e5).toFixed(1).replace(/\.0$/, '')}L`;
  return `৳${value.toLocaleString('en-BD')}`;
}

export type Trend = { text: string; tone: 'up' | 'down' | 'flat' };

/** Signed change between two periods; `goodWhenDown` flips the colour for metrics like cancellations. */
export function trendOf(current: number, prior: number, goodWhenDown = false): Trend {
  if (!prior && !current) return { text: '—', tone: 'flat' };
  if (!prior) return { text: 'new', tone: goodWhenDown ? 'down' : 'up' };
  const pct = Math.round((current - prior) / prior * 100);
  if (pct === 0) return { text: '±0%', tone: 'flat' };
  const rising = pct > 0;
  const tone = (rising === !goodWhenDown ? 'up' : 'down') as Trend['tone'];
  return { text: `${rising ? '+' : ''}${pct}%`, tone };
}

/** Short day label for chart axes; `full` carries the readable date for tooltips. */
export function dayLabel(day: string) {
  const date = new Date(day + 'T00:00:00Z');
  return {
    label: day.slice(8),
    full: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date),
  };
}

const statusLabels: Record<string, string> = {
  HELD: 'Held', CONFIRMED: 'Confirmed', IN_PROGRESS: 'In progress', COMPLETED: 'Completed',
  CANCELLED: 'Cancelled', EXPIRED: 'Expired', NO_SHOW: 'No show',
  PENDING: 'Pending', QUOTED: 'Quoted', CLOSED: 'Closed',
  APPLIED: 'Applied', REVIEW_RISK: 'Risk review', REVIEW_AMOUNT: 'Amount review',
  REVIEW_LATE: 'Late review', REVIEW_DUPLICATE: 'Duplicate review',
};

export function statusLabel(status: string | null | undefined) {
  return status ? statusLabels[status] ?? status.replaceAll('_', ' ').toLowerCase() : '—';
}

export function statusClass(status: string | null | undefined) {
  return 'pill ' + (status ?? 'none').toLowerCase().replace('_', '-');
}

/** Truncates a UUID so lists stay readable while remaining unambiguous. */
export function shortId(id: string | null | undefined) {
  return id ? id.slice(0, 8) : '—';
}
