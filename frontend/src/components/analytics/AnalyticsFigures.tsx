import { useId } from 'react';
import { motion } from 'motion/react';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { chartStart, workspaceMotion } from '@/lib/workspaceMotion';
import type { BookingTrendPoint, UtilizationMetric } from '@/types/api';

const statuses = [
  { key: 'confirmedCount', label: 'Confirmed', color: 'var(--chart-confirmed)' },
  { key: 'completedCount', label: 'Completed', color: 'var(--chart-completed)' },
  { key: 'cancelledCount', label: 'Cancelled', color: 'var(--chart-cancelled)' },
] as const;
const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const plotWidth = 640;
const plotHeight = 184;
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

function FigureLoading({ kind }: { kind: 'trend' | 'donut' | 'bars' }) {
  return <div aria-hidden="true" className={`analytics-figure-loader analytics-figure-loader--${kind}`}>
    {Array.from({ length: kind === 'bars' ? 5 : 1 }, (_, index) => <span key={index} />)}
  </div>;
}

export function BookingTrendFigure({ points, loading }: { points: BookingTrendPoint[]; loading: boolean }) {
  const reduced = useWorkspaceReducedMotion();
  const gradient = useId();
  if (loading) return <FigureLoading kind="trend" />;
  if (!points.length) return <p className="analytics-figure-empty">No trend data available for the selected period.</p>;

  const max = Math.max(4, 4 * Math.ceil(Math.max(...points.map(point =>
    Math.max(point.confirmedCount + point.completedCount, point.cancelledCount))) / 4));
  const xAt = (index: number) => points.length === 1 ? plotWidth / 2 : index * plotWidth / (points.length - 1);
  const yAt = (value: number) => plotHeight - value / max * plotHeight;
  const coords = points.map((point, index) => [xAt(index), yAt(point.confirmedCount + point.completedCount)]);
  const active = coords.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x},${y}`).join(' ');
  const cancelled = points.map((point, index) => `${index === 0 ? 'M' : 'L'}${xAt(index)},${yAt(point.cancelledCount)}`).join(' ');
  const area = `${active} L${xAt(points.length - 1)},${plotHeight} L${xAt(0)},${plotHeight} Z`;
  const labels = points.filter((_, index) => index % Math.ceil(points.length / 6) === 0 || index === points.length - 1);
  const ticks = [max, max * .75, max * .5, max * .25, 0];
  const transition = { duration: reduced ? workspaceMotion.reduced : workspaceMotion.chart,
    delay: reduced ? 0 : chartStart, ease: workspaceMotion.enterEase };

  return <figure className="analytics-trend">
    <figcaption className="analytics-legend">
      <span><i className="analytics-legend-key" style={{ background: 'var(--chart-confirmed)' }} /> Confirmed + completed</span>
      <span><i className="analytics-legend-key" style={{ background: 'var(--chart-cancelled)' }} /> Cancelled</span>
    </figcaption>
    <div className="analytics-trend-plot" aria-hidden="true">
      <div className="analytics-trend-ticks">{ticks.map(tick => <span key={tick}>{number.format(tick)}</span>)}</div>
      <svg viewBox={`0 0 ${plotWidth} ${plotHeight}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
          <stop offset="0" stopColor="var(--chart-confirmed)" stopOpacity=".27" />
          <stop offset="1" stopColor="var(--chart-confirmed)" stopOpacity=".02" />
        </linearGradient></defs>
        {ticks.map(tick => <line key={tick} x1={0} x2={plotWidth} y1={yAt(tick)} y2={yAt(tick)} className="analytics-grid-line" />)}
        <motion.path d={area} fill={`url(#${gradient})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={transition} />
        <motion.path d={active} fill="none" stroke="var(--chart-confirmed)" vectorEffect="non-scaling-stroke" strokeWidth={2}
          initial={reduced ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={transition} />
        <motion.path d={cancelled} fill="none" stroke="var(--chart-cancelled)" vectorEffect="non-scaling-stroke" strokeDasharray="5 4" strokeWidth={2}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={transition} />
        {points.length === 1 && <>
          <circle cx={coords[0][0]} cy={coords[0][1]} r="4" fill="var(--chart-confirmed)" />
          <circle cx={xAt(0)} cy={yAt(points[0].cancelledCount)} r="3" fill="var(--chart-cancelled)" />
        </>}
      </svg>
      <div className="analytics-trend-dates">{labels.map(point => <span key={point.date}>{dateLabel.format(new Date(point.date))}</span>)}</div>
    </div>
    <details className="analytics-trend-values">
      <summary>Daily values</summary>
      <div className="analytics-values-scroll">
        <table><thead><tr><th scope="col">Date</th><th scope="col">Confirmed</th><th scope="col">Completed</th><th scope="col">Cancelled</th></tr></thead>
          <tbody>{points.map(point => <tr key={point.date}><th scope="row">{dateLabel.format(new Date(point.date))}</th>
            <td>{point.confirmedCount}</td><td>{point.completedCount}</td><td>{point.cancelledCount}</td></tr>)}</tbody></table>
      </div>
    </details>
  </figure>;
}

export function BookingStatusFigure({ points, loading }: { points: BookingTrendPoint[]; loading: boolean }) {
  const reduced = useWorkspaceReducedMotion();
  if (loading) return <FigureLoading kind="donut" />;

  const counts = statuses.map(status => ({ ...status, count: points.reduce((sum, point) => sum + point[status.key], 0) }));
  const total = counts.reduce((sum, status) => sum + status.count, 0);
  if (total === 0) return <p className="analytics-figure-empty">No bookings in this period.</p>;

  const segments: string[] = [];
  let cumulativeCount = 0;
  for (const status of counts) {
    if (status.count === 0) continue;
    const start = cumulativeCount / total * 100;
    cumulativeCount += status.count;
    segments.push(`${status.color} ${start}% ${cumulativeCount / total * 100}%`);
  }
  const ring = segments.length === 1 ? counts.find(status => status.count === total)?.color
    : `conic-gradient(${segments.join(', ')})`;

  return <figure className="analytics-donut-figure">
    <motion.div className="analytics-donut" style={{ background: ring }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduced ? workspaceMotion.reduced : workspaceMotion.chart,
        delay: reduced ? 0 : chartStart, ease: workspaceMotion.enterEase }}>
      <span><strong>{number.format(total)}</strong>Bookings</span>
    </motion.div>
    <figcaption><ul className="analytics-status-list">
      {counts.map(status => <li key={status.key}><i className="analytics-legend-key" aria-hidden="true" style={{ background: status.color }} />
        <span>{status.label}</span><strong>{number.format(status.count)}</strong></li>)}
    </ul></figcaption>
  </figure>;
}

export function AnalyticsRanking({ metrics, loading }: { metrics: UtilizationMetric[]; loading: boolean }) {
  const eligible = metrics.flatMap(metric => metric.utilizationPercent === null ? [] : [{
    id: metric.resource.id, label: metric.resource.name, value: metric.utilizationPercent,
  }]);
  const rows = eligible.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)).slice(0, 6);
  return <FigureBars rows={rows} loading={loading} scale={100} suffix="%" empty="No resources with configured operating time." />;
}

export function WeekdayFigure({ points, loading }: { points: BookingTrendPoint[]; loading: boolean }) {
  const totals = dayNames.map(() => 0);
  for (const point of points) {
    const weekday = (new Date(point.date).getUTCDay() + 6) % 7;
    totals[weekday] += point.confirmedCount + point.completedCount;
  }
  const rows = points.length > 0 ? dayNames.map((label, index) => ({ id: label, label, value: totals[index] })) : [];
  return <FigureBars rows={rows} loading={loading} scale={1} empty="No daily booking data for this period." />;
}

function FigureBars({ rows, loading, scale, suffix = '', empty }: {
  rows: { id: string; label: string; value: number }[];
  loading: boolean;
  scale: number;
  suffix?: string;
  empty: string;
}) {
  const reduced = useWorkspaceReducedMotion();
  const max = Math.max(scale, ...rows.map(row => row.value));
  if (loading) return <FigureLoading kind="bars" />;
  if (!rows.length) return <p className="analytics-figure-empty">{empty}</p>;

  return <ul className="analytics-figure-bars">
    {rows.map(row => <li key={row.id}>
      <span title={row.label}>{row.label}</span>
      <div className="analytics-bar-track" aria-hidden="true"><motion.i
        style={{ width: `${Math.max(0, row.value) / max * 100}%`, originX: 0 }}
        initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }}
        transition={{ duration: workspaceMotion.chart, delay: reduced ? 0 : chartStart, ease: workspaceMotion.enterEase }} /></div>
      <strong>{number.format(row.value)}{suffix}</strong>
    </li>)}
  </ul>;
}
