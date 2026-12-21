'use client';

import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { niceMax, type Point } from './charts';
import { compactTaka } from './format';

const formatters = {
  taka: compactTaka,
  count: (value: number) => `${Math.round(value)}`,
} as const;

/** Single-series trend: 2px line, 10% area wash, end marker, crosshair + snapping tooltip. */
export function AreaChart({ points, format, height = 210 }: {
  points: Point[]; format: keyof typeof formatters; height?: number;
}) {
  const formatValue = formatters[format];
  const wrap = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);

  const width = 620;
  const padLeft = 58;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 24;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const max = niceMax(Math.max(...points.map(point => point.value), 1));
  const x = (index: number) => padLeft + index * (plotWidth / Math.max(points.length - 1, 1));
  const y = (value: number) => padTop + (1 - value / max) * plotHeight;
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join('');
  const area = `${line}L${x(points.length - 1).toFixed(1)},${y(0).toFixed(1)}L${x(0).toFixed(1)},${y(0).toFixed(1)}Z`;
  const ticks = [0, max / 2, max];
  const end = points.length - 1;

  function seek(event: PointerEvent<HTMLDivElement>) {
    const box = wrap.current?.getBoundingClientRect();
    if (!box) return;
    const chartX = (event.clientX - box.left) / box.width * width;
    const index = Math.round((chartX - padLeft) / (plotWidth / Math.max(points.length - 1, 1)));
    setActive(Math.max(0, Math.min(points.length - 1, index)));
  }

  function nudge(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setActive(current => {
      const base = current ?? end;
      return event.key === 'ArrowLeft' ? Math.max(0, base - 1) : Math.min(end, base + 1);
    });
  }

  const tip = active === null ? null : points[active];

  return <div className="chart-wrap" ref={wrap} tabIndex={0} role="img"
    aria-label="Area chart. Use arrow keys to inspect values."
    onPointerMove={seek} onPointerLeave={() => setActive(null)} onKeyDown={nudge}
    style={{ outlineOffset: 2 }}>
    <svg viewBox={`0 0 ${width} ${height}`}>
      {ticks.map(tick => <g key={tick}>
        <line className="grid-line" x1={padLeft} x2={width - padRight} y1={y(tick)} y2={y(tick)} opacity={tick === 0 ? 1 : 0.7} />
        <text className="tick-label" x={padLeft - 6} y={y(tick) + 3.5} textAnchor="end">{formatValue(tick)}</text>
      </g>)}
      <path className="area-fill" d={area} />
      <path className="area-line" d={line} />
      {active !== null && <line className="cross-line" x1={x(active)} x2={x(active)} y1={padTop} y2={y(0)} />}
      <circle className="area-point" cx={x(end)} cy={y(points[end].value)} r="4" />
      {active !== null && <circle className="area-point" cx={x(active)} cy={y(points[active].value)} r="4" />}
      {points.map((point, index) => index % 2 === 0 ? <text key={point.label + '-axis'} className="axis-label"
        x={x(index)} y={height - 7} textAnchor="middle">{point.label}</text> : null)}
    </svg>
    {tip && <div className="bar-tip" role="status"
      style={{ left: `${Math.max(12, Math.min(88, x(active!) / width * 100))}%`, bottom: `${(height - y(points[active!].value)) / height * 100}%`, opacity: 1 }}>
      <b>{formatValue(tip.value)}</b> · {tip.full ?? tip.label}
    </div>}
  </div>;
}
