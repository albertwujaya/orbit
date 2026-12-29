import { type KeyboardEvent, type PointerEvent, useState } from 'react';
import { dayMonth, type Formats, fullDate, monthYear } from './format.ts';
import { niceTicks, type Point } from './ledger.ts';

// Both charts draw in a 100 x 100 box that stretches; labels are HTML so they never stretch.
const xAt = (index: number, count: number) => (count > 1 ? (index / (count - 1)) * 100 : 50);
const yAt = (cents: number, min: number, max: number) => 100 - ((cents - min) / (max - min || 1)) * 100;
const linePath = (points: Point[], min: number, max: number) =>
  points.map((point, i) => `${i ? 'L' : 'M'}${xAt(i, points.length).toFixed(3)} ${yAt(point.cents, min, max).toFixed(3)}`).join('');

export function BalanceChart({ points, formats }: { points: Point[]; formats: Formats }) {
  const [active, setActive] = useState<number | null>(null);
  const last = points.length - 1;
  const index = Math.min(active ?? last, last);
  const point = points[index]!;
  const values = points.map(p => p.cents);
  const ticks = niceTicks(values.reduce((a, b) => Math.min(a, b)), values.reduce((a, b) => Math.max(a, b)));
  const min = ticks[0]!;
  const max = ticks.at(-1)!;
  const x = xAt(index, points.length);
  const dates = [...new Set([0, 1, 2, 3].map(i => Math.round((i / 3) * last)))];
  const dateLabel = points.length > 92 ? monthYear : dayMonth;

  const onPointer = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last))));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, PageUp: index - 30, PageDown: index + 30, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.max(0, Math.min(last, next)));
  };

  return (
    <div className="chart">
      <div className="plot" role="slider" tabIndex={0} aria-label="Balance by day" aria-valuemin={0} aria-valuemax={last} aria-valuenow={index}
        aria-valuetext={`${fullDate(point.date)}, ${formats.money(point.cents)}`}
        onPointerMove={onPointer} onPointerDown={onPointer} onPointerLeave={() => setActive(null)} onKeyDown={onKeyDown}
        onFocus={() => setActive(value => value ?? last)} onBlur={() => setActive(null)}>
        {ticks.map(tick => (
          <div className="tick" key={tick} style={{ top: `${yAt(tick, min, max)}%` }}><span>{formats.axisMoney(tick)}</span></div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path className="line" d={linePath(points, min, max)} /></svg>
        {active !== null && <div className="crosshair" style={{ left: `${x}%` }} />}
        <div className="dot" style={{ left: `${x}%`, top: `${yAt(point.cents, min, max)}%` }} />
        {active !== null && (
          <div className="tooltip" style={{ left: `${x}%`, transform: `translateX(-${x}%)` }}><strong>{formats.money(point.cents)}</strong>{fullDate(point.date)}</div>
        )}
      </div>
      <div className="dates" aria-hidden="true">
        {dates.map(i => <span key={i} style={{ left: `${xAt(i, points.length)}%`, transform: `translateX(-${xAt(i, points.length)}%)` }}>{dateLabel(points[i]!.date)}</span>)}
      </div>
    </div>
  );
}

/** The whole history from a zero baseline, with the days shown above marked on it. */
export function HistoryStrip({ points, from }: { points: Point[]; from: number }) {
  const values = points.map(p => p.cents);
  const min = values.reduce((a, b) => Math.min(a, b), 0);
  const max = values.reduce((a, b) => Math.max(a, b), 0);
  const zero = yAt(0, min, max);
  const start = points.length > 1 ? xAt(from, points.length) : 0;
  return (
    <figure className="history">
      <div className="strip">
        <div className="window" style={{ left: `${start}%` }} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path className="area" d={`${linePath(points, min, max)}L100 ${zero}L0 ${zero}Z`} />
          <path className="line" d={linePath(points, min, max)} />
        </svg>
      </div>
      <figcaption><span>Full history from {monthYear(points[0]!.date)}</span><span>Highlighted: the days shown above</span></figcaption>
    </figure>
  );
}
