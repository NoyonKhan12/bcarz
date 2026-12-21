import type { ReactNode } from 'react';

export type Point = { label: string; value: number; full?: string };

/** Rounds a y-axis ceiling to a clean number so ticks read as 0 / 25 / 50 style steps. */
export function niceMax(value: number) {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const multiple of [1, 2, 2.5, 5, 10]) {
    if (value <= multiple * power) return multiple * power;
  }
  return 10 * power;
}

/** Columns for daily counts: thin marks, 4px rounded data-end, square baseline, per-mark tooltip. */
export function ColumnChart({ points, formatValue, height = 200, animate = true }: {
  points: Point[]; formatValue: (value: number) => string; height?: number; animate?: boolean;
}) {
  const width = 620;
  const padLeft = 38;
  const padRight = 6;
  const padTop = 16;
  const padBottom = 24;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const max = niceMax(Math.max(...points.map(point => point.value), 1));
  const y = (value: number) => padTop + (1 - value / max) * plotHeight;
  const slot = plotWidth / Math.max(points.length, 1);
  const barWidth = Math.min(24, slot * 0.55);
  const ticks = [0, max / 2, max];
  const peak = points.reduce((best, point, index) => point.value > points[best].value ? index : best, 0);

  const column = (x: number, top: number) => {
    const bottom = y(0);
    const h = Math.max(bottom - top, 1);
    const r = Math.min(4, barWidth / 2, h);
    return `M${x},${bottom} L${x},${top + r} Q${x},${top} ${x + r},${top} L${x + barWidth - r},${top} Q${x + barWidth},${top} ${x + barWidth},${top + r} L${x + barWidth},${bottom} Z`;
  };

  return <div className="chart-wrap">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Column chart">
      {ticks.map(tick => <g key={tick}>
        <line className="grid-line" x1={padLeft} x2={width - padRight}
          y1={y(tick)} y2={y(tick)} opacity={tick === 0 ? 1 : 0.7} />
        <text className="tick-label" x={padLeft - 6} y={y(tick) + 3.5} textAnchor="end">{formatValue(tick)}</text>
      </g>)}
      {points.map((point, index) => {
        const x = padLeft + index * slot + (slot - barWidth) / 2;
        const top = y(point.value);
        return <path key={point.label} className={animate ? 'bar-col' : undefined}
          d={column(x, top)} fill="var(--chart-1)"
          style={animate ? { animationDelay: `${index * 35}ms` } : undefined} />;
      })}
      {points.map((point, index) => {
        const x = padLeft + index * slot + (slot - barWidth) / 2;
        if (point.value <= 0) return null;
        const show = index === peak && points[peak].value > 0;
        return show ? <text key={point.label + '-label'} className="bar-label" x={x + barWidth / 2}
          y={y(point.value) - 5} textAnchor="middle">{formatValue(point.value)}</text> : null;
      })}
      {points.map((point, index) => index % 2 === 0 ? <text key={point.label + '-axis'} className="axis-label"
        x={padLeft + index * slot + slot / 2} y={height - 7} textAnchor="middle">{point.label}</text> : null)}
    </svg>
    {points.map((point, index) => <button type="button" key={point.label + '-hit'} className="bar-hit"
      style={{ left: `${(padLeft + index * slot + slot / 2) / width * 100}%`, width: `${slot / width * 100}%` }}
      aria-label={`${point.full ?? point.label}: ${formatValue(point.value)}`}>
      <span className="bar-tip"><b>{formatValue(point.value)}</b> · {point.full ?? point.label}</span>
    </button>)}
  </div>;
}

/** Stat-tile trend: de-emphasis stroke with the current period picked out in the accent. */
export function Sparkline({ values, width = 104, height = 30 }: { values: number[]; width?: number; height?: number }) {
  const pts = values.slice(-12);
  if (pts.length < 2) return null;
  const max = Math.max(...pts, 1);
  const step = width / (pts.length - 1);
  const y = (value: number) => height - 4 - (value / max) * (height - 10);
  const coords = pts.map((value, index) => `${(index * step).toFixed(1)},${y(value).toFixed(1)}`);
  return <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden="true" style={{ flex: '0 0 auto' }}>
    <polyline points={coords.join(' ')} fill="none" stroke="var(--spark)" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" />
    <polyline points={coords.slice(-2).join(' ')} fill="none" stroke="var(--chart-1)" strokeWidth="1.5"
      strokeLinecap="round" />
    <circle cx={(pts.length - 1) * step} cy={y(pts[pts.length - 1])} r="3" fill="var(--chart-1)"
      stroke="var(--surface)" strokeWidth="2" />
  </svg>;
}

/** Single ratio against a whole: accent fill on a lighter step of the same ramp. */
export function Meter({ pct, width = 320 }: { pct: number; width?: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return <svg viewBox={`0 0 ${width} 10`} role="img" aria-label={`${Math.round(clamped)} percent`}>
    <rect className="meter-track" x="0" y="0" width={width} height="10" rx="5" />
    {clamped > 0 && <rect className="meter-fill" x="0" y="0" width={Math.max(width * clamped / 100, 10)} height="10" rx="5" />}
  </svg>;
}

export function ChartCard({ title, note, legend, children, table }: {
  title: string; note?: string; legend?: ReactNode; children: ReactNode; table: ReactNode;
}) {
  return <section className="card chart-card">
    <div className="card-head">
      <h2>{title}</h2>
      {note && <span className="head-note">{note}</span>}
    </div>
    {legend && <div className="chart-legend">{legend}</div>}
    <div className="card-body">{children}</div>
    <details className="table-view">
      <summary>View as table</summary>
      {table}
    </details>
  </section>;
}

export function TableTwin({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return <div className="card-body" style={{ paddingTop: 0 }}>
    <table className="data-table">
      <thead><tr>{head.map(cell => <th key={cell}>{cell}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex} className={cellIndex > 0 ? 'num' : undefined}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}
