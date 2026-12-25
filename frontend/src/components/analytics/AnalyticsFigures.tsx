import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { chartStart, popoverMotion, workspaceMotion } from '@/lib/workspaceMotion';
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
const donutInnerRadius = 29;
const donutOuterRadius = 42;
const donutLift = 7.5;
const donutMajorityLift = 4;
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 });

function useChartSelection<Key extends string | number>(points: BookingTrendPoint[]) {
  const [state, setState] = useState<{ points: BookingTrendPoint[]; preview: Key | null; pinned: Key | null }>();
  const selection = state?.points === points ? state : undefined;
  const pinned = selection?.pinned ?? null;
  const active = selection?.preview ?? pinned;

  function preview(key: Key | null) {
    if (key !== (selection?.preview ?? null)) setState({ points, preview: key, pinned });
  }

  function toggle(key: Key) {
    setState({ points, preview: null, pinned: key === pinned ? null : key });
  }

  function dismissOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && active !== null) {
      event.stopPropagation();
      setState(undefined);
    }
  }

  function itemProps(key: Key) {
    return {
      'aria-pressed': pinned === key,
      'data-active': active === key,
      onPointerEnter: (event: PointerEvent) => { if (event.pointerType !== 'touch') preview(key); },
      onPointerLeave: () => preview(null),
      onFocus: () => preview(key),
      onBlur: () => preview(null),
      onClick: () => toggle(key),
    };
  }

  return { active, pinned, preview, toggle, dismissOnEscape, itemProps };
}

type ChartDetail = { title: string; rows: { label: string; count: number; color: string }[]; total?: number };
type ChartAnchor = { x: number; y: number };

function ChartTooltip({ anchor, detail }: { anchor: ChartAnchor; detail?: ChartDetail }) {
  return <div className="analytics-chart-tooltip-lane" aria-live="polite" aria-atomic="true">
    <AnimatePresence>
      {detail && <ChartTooltipPanel key="chart-detail" anchor={anchor} detail={detail} />}
    </AnimatePresence>
  </div>;
}

function ChartTooltipPanel({ anchor, detail }: { anchor: ChartAnchor; detail: ChartDetail }) {
  const reduced = useWorkspaceReducedMotion();
  const present = useIsPresent();
  const appearance = popoverMotion(reduced);

  return <motion.div className="analytics-chart-tooltip" role="tooltip" aria-hidden={!present}
    layout={reduced ? false : 'position'}
    initial={appearance.initial} animate={appearance.animate}
    exit={{ opacity: 0, transition: { duration: reduced ? workspaceMotion.reduced : workspaceMotion.exit, ease: workspaceMotion.exitEase } }}
    transition={{ ...appearance.transition, layout: workspaceMotion.pressSpring }}
    style={{
      insetInlineStart: `clamp(0px, ${anchor.x}% - var(--an-tooltip-width) / 2, max(0px, 100% - var(--an-tooltip-width)))`,
      bottom: `calc(var(--an-tooltip-clearance) - var(--an-plot-gap) - var(--an-plot-height) * ${anchor.y})`,
    }}>
    <strong>{detail.title}</strong>
    <dl>{detail.rows.map(row => <div key={row.label}>
      <dt><i className="analytics-legend-key" aria-hidden="true" style={{ background: row.color }} />{row.label}</dt>
      <dd>{number.format(row.count)}</dd>
    </div>)}
      {detail.total !== undefined && <div className="analytics-chart-tooltip-total">
        <dt>Total</dt><dd>{number.format(detail.total)}</dd>
      </div>}
    </dl>
  </motion.div>;
}

function FigureLoading({ kind }: { kind: 'trend' | 'donut' | 'bars' }) {
  return <div aria-hidden="true" className={`analytics-figure-loader analytics-figure-loader--${kind}`}>
    {Array.from({ length: kind === 'bars' ? 5 : 1 }, (_, index) => <span key={index} />)}
  </div>;
}

function smoothChartPath(locations: readonly (readonly [number, number])[]) {
  const changes = locations.slice(1).map(([, y], index) => y - locations[index][1]);
  const tangents = locations.map((_, index) => {
    const before = changes[index - 1];
    const after = changes[index];
    if (before === undefined || after === undefined) return before ?? after ?? 0;
    // Flatten at a peak or trough. Otherwise use the harmonic mean to avoid overshooting between dates.
    return before * after > 0 ? 2 * before * after / (before + after) : 0;
  });
  return locations.map(([x, y], index) => {
    if (index === 0) return `M${x},${y}`;
    const [previousX, previousY] = locations[index - 1];
    const third = (x - previousX) / 3;
    return `C${previousX + third},${previousY + tangents[index - 1] / 3} ${x - third},${y - tangents[index] / 3} ${x},${y}`;
  }).join(' ');
}

export function BookingTrendFigure({ points, loading }: { points: BookingTrendPoint[]; loading: boolean }) {
  const reduced = useWorkspaceReducedMotion();
  const gradient = useId();
  const helpId = useId();
  const selection = useChartSelection<number>(points);
  if (loading) return <FigureLoading kind="trend" />;
  if (!points.length) return <p className="analytics-figure-empty">No trend data available for the selected period.</p>;

  const max = Math.max(4, 4 * Math.ceil(Math.max(...points.map(point =>
    Math.max(point.confirmedCount + point.completedCount, point.cancelledCount))) / 4));
  const xAt = (index: number) => points.length === 1 ? plotWidth / 2 : index * plotWidth / (points.length - 1);
  const yAt = (value: number) => plotHeight - value / max * plotHeight;
  const coords = points.map((point, index) => [xAt(index), yAt(point.confirmedCount + point.completedCount)] as const);
  const active = smoothChartPath(coords);
  const cancelled = smoothChartPath(points.map((point, index) => [xAt(index), yAt(point.cancelledCount)]));
  const area = `${active} L${xAt(points.length - 1)},${plotHeight} L${xAt(0)},${plotHeight} Z`;
  const labels = points.filter((_, index) => index % Math.ceil(points.length / 6) === 0 || index === points.length - 1);
  const ticks = [max, max * .75, max * .5, max * .25, 0];
  const transition = { duration: reduced ? workspaceMotion.reduced : workspaceMotion.chart,
    delay: reduced ? 0 : chartStart, ease: workspaceMotion.enterEase };
  const selectedIndex = selection.active ?? 0;
  const selectedPoint = selection.active === null ? undefined : points[selectedIndex];
  const position = xAt(selectedIndex) / plotWidth * 100;
  const anchorY = selectedPoint ? yAt(Math.max(
    selectedPoint.confirmedCount + selectedPoint.completedCount, selectedPoint.cancelledCount,
  )) / plotHeight : 0;

  function indexAt(clientX: number, bounds: DOMRect) {
    if (!bounds.width) return selectedIndex;
    const fraction = Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width));
    return Math.round(fraction * (points.length - 1));
  }

  function navigateDates(event: KeyboardEvent<HTMLButtonElement>) {
    const next = {
      ArrowLeft: Math.max(selectedIndex - 1, 0),
      ArrowRight: Math.min(selectedIndex + 1, points.length - 1),
      Home: 0,
      End: points.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selection.preview(next);
  }

  return <figure className="analytics-trend" data-reduced-motion={reduced} onKeyDown={selection.dismissOnEscape}>
    <figcaption className="analytics-legend">
      <span><i className="analytics-legend-key" style={{ background: 'var(--chart-confirmed)' }} /> Confirmed + completed</span>
      <span><i className="analytics-legend-key" style={{ background: 'var(--chart-cancelled)' }} /> Cancelled</span>
    </figcaption>
    <div className="analytics-trend-plot">
      <ChartTooltip anchor={{ x: position, y: anchorY }} detail={selectedPoint && {
        title: dateLabel.format(new Date(selectedPoint.date)),
        rows: statuses.map(status => ({ ...status, count: selectedPoint[status.key] })),
      }} />
      <div className="analytics-trend-ticks" aria-hidden="true">{ticks.map(tick => <span key={tick}>{number.format(tick)}</span>)}</div>
      <div className="analytics-trend-canvas">
        <svg viewBox={`0 0 ${plotWidth} ${plotHeight}`} preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
            <stop offset="0" stopColor="var(--chart-confirmed)" stopOpacity=".27" />
            <stop offset="1" stopColor="var(--chart-confirmed)" stopOpacity=".02" />
          </linearGradient></defs>
          {ticks.map(tick => <line key={tick} x1={0} x2={plotWidth} y1={yAt(tick)} y2={yAt(tick)} className="analytics-grid-line" />)}
          <g className="analytics-trend-series" data-muted={Boolean(selectedPoint)}>
            <motion.path d={area} fill={`url(#${gradient})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={transition} />
            <motion.path d={active} fill="none" stroke="var(--chart-confirmed)" vectorEffect="non-scaling-stroke" strokeWidth={2}
              strokeLinecap="round" initial={reduced ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={transition} />
            <motion.path d={cancelled} fill="none" stroke="var(--chart-cancelled)" vectorEffect="non-scaling-stroke" strokeDasharray="5 4" strokeWidth={2}
              strokeLinecap="round" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={transition} />
            {points.length === 1 && <>
              <circle cx={coords[0][0]} cy={coords[0][1]} r="4" fill="var(--chart-confirmed)" />
              <circle cx={xAt(0)} cy={yAt(points[0].cancelledCount)} r="3" fill="var(--chart-cancelled)" />
            </>}
          </g>
        </svg>
        {selectedPoint && <div aria-hidden="true" className="analytics-trend-guide" style={{ left: `${position}%` }}>
          <i style={{ top: `${yAt(selectedPoint.confirmedCount + selectedPoint.completedCount) / plotHeight * 100}%`, color: 'var(--chart-confirmed)' }} />
          <i style={{ top: `${yAt(selectedPoint.cancelledCount) / plotHeight * 100}%`, color: 'var(--chart-cancelled)' }} />
        </div>}
        <p id={helpId} className="sr-only">Use left and right arrows to browse dates. Press Enter to pin the date or Escape to clear it.</p>
        <button type="button" className="analytics-trend-target" aria-label="Explore booking dates" aria-describedby={helpId}
          aria-pressed={selection.pinned !== null}
          onPointerMove={event => {
            if (event.pointerType !== 'touch') selection.preview(indexAt(event.clientX, event.currentTarget.getBoundingClientRect()));
          }}
          onPointerLeave={() => selection.preview(null)}
          onFocus={() => selection.preview(selectedIndex)}
          onBlur={() => selection.preview(null)}
          onKeyDown={navigateDates}
          onClick={event => selection.toggle(event.detail === 0
            ? selectedIndex : indexAt(event.clientX, event.currentTarget.getBoundingClientRect()))} />
      </div>
      <div className="analytics-trend-dates" aria-hidden="true">{labels.map(point => <span key={point.date}>{dateLabel.format(new Date(point.date))}</span>)}</div>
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
  const figure = useRef<HTMLElement>(null);
  const selection = useChartSelection<(typeof statuses)[number]['key']>(points);
  if (loading) return <FigureLoading kind="donut" />;

  const counts = statuses.map(status => ({ ...status, count: points.reduce((sum, point) => sum + point[status.key], 0) }));
  const total = counts.reduce((sum, status) => sum + status.count, 0);
  if (total === 0) return <p className="analytics-figure-empty">No bookings in this period.</p>;

  const segments: ((typeof counts)[number] & { start: number; end: number })[] = [];
  let cumulativeCount = 0;
  for (const status of counts) {
    if (status.count === 0) continue;
    const start = cumulativeCount / total * 100;
    cumulativeCount += status.count;
    segments.push({ ...status, start, end: cumulativeCount / total * 100 });
  }
  const selected = counts.find(status => status.key === selection.active);
  const liftedSegment = !reduced && segments.length > 1 ? segments.find(segment => segment.key === selection.active) : undefined;
  const coversMajority = liftedSegment && liftedSegment.end - liftedSegment.start > 50;
  const liftDirection = liftedSegment ? (liftedSegment.start + liftedSegment.end) * Math.PI / 100 : 0;
  const liftDistance = liftedSegment && !coversMajority ? donutLift : 0;
  const liftX = liftDistance * Math.sin(liftDirection);
  const liftY = -liftDistance * Math.cos(liftDirection);
  const liftScale = coversMajority ? (donutOuterRadius + donutMajorityLift) / donutOuterRadius : 1;

  function segmentAt(clientX: number, clientY: number, bounds: DOMRect) {
    if (!bounds.width || !bounds.height) return undefined;
    const x = (clientX - bounds.left) / bounds.width * 100 - 50;
    const y = (clientY - bounds.top) / bounds.height * 100 - 50;
    const liftedPosition = liftedSegment && donutAngleAt((x - liftX) / liftScale, (y - liftY) / liftScale);
    if (liftedSegment && liftedPosition !== undefined && liftedPosition >= liftedSegment.start && liftedPosition < liftedSegment.end) {
      return liftedSegment.key;
    }
    const position = donutAngleAt(x, y);
    return position === undefined ? undefined
      : segments.find(segment => position >= segment.start && position < segment.end)?.key;
  }

  return <figure ref={figure} tabIndex={-1} aria-label="Booking status breakdown"
    className="analytics-donut-figure" onKeyDown={selection.dismissOnEscape}>
    <motion.div className="analytics-donut"
      onPointerMove={event => {
        if (event.pointerType !== 'touch') {
          selection.preview(segmentAt(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect()) ?? null);
        }
      }}
      onPointerLeave={() => selection.preview(null)}
      onClick={event => {
        const key = segmentAt(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
        if (key) {
          figure.current?.focus({ preventScroll: true });
          selection.toggle(key);
        }
      }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduced ? workspaceMotion.reduced : workspaceMotion.chart,
        delay: reduced ? 0 : chartStart, ease: workspaceMotion.enterEase }}>
      <svg className="analytics-donut-ring" viewBox="0 0 100 100" aria-hidden="true">
        {segments.map(segment => {
          const isActive = segment.key === selection.active;
          const isMuted = Boolean(selected && !isActive);
          const span = segment.end - segment.start;
          const gap = segments.length > 1 ? Math.min(.65, span / 6) : 0;
          const visibleSpan = span - 2 * gap;
          const mark = <circle className="analytics-donut-segment" data-active={isActive} data-muted={isMuted} cx={50} cy={50}
            r={(donutOuterRadius + donutInnerRadius) / 2} fill="none" stroke={segment.color}
            strokeWidth={donutOuterRadius - donutInnerRadius} pathLength={100}
            strokeDasharray={gap ? `${visibleSpan} ${100 - visibleSpan}` : undefined}
            strokeDashoffset={gap ? -(segment.start + gap) : undefined} transform="rotate(-90 50 50)" />;
          return <motion.g key={segment.key} initial={false} animate={{ opacity: isMuted ? .26 : 1 }}
            transition={{ duration: reduced ? workspaceMotion.reduced : workspaceMotion.micro, ease: workspaceMotion.enterEase }}>
            {segment === liftedSegment ? <motion.g
              style={{ transformBox: 'view-box', transformOrigin: '50% 50%' }}
              initial={{ x: 0, y: 0, scale: 1 }} animate={{ x: liftX, y: liftY, scale: liftScale }}
              transition={workspaceMotion.pressSpring}>{mark}</motion.g> : mark}
          </motion.g>;
        })}
      </svg>
      <div className="analytics-donut-readout" aria-live="polite" aria-atomic="true" style={{ width: `${donutInnerRadius * 2}%` }}>
        <AnimatePresence initial={false}>
          <motion.div key={selected?.key ?? 'total'} className="analytics-donut-readout-content"
            initial={{ opacity: .55 }} animate={{ opacity: 1 }}
            transition={{ duration: reduced ? workspaceMotion.reduced : workspaceMotion.micro, ease: workspaceMotion.enterEase }}>
            <strong className="analytics-donut-count">{number.format(selected?.count ?? total)}</strong>
            <span>{selected?.label ?? 'Bookings'}</span>
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
    <figcaption><ul className="analytics-status-list">
      {counts.map(status => <li key={status.key}>
        <button type="button" aria-label={`${status.label}, ${number.format(status.count)}`} {...selection.itemProps(status.key)}>
          <i className="analytics-legend-key" aria-hidden="true" style={{ background: status.color }} />
          <span>{status.label}</span><strong>{percent.format(status.count / total)}</strong>
        </button>
      </li>)}
    </ul></figcaption>
  </figure>;
}

function donutAngleAt(x: number, y: number) {
  const radius = Math.hypot(x, y);
  if (radius < donutInnerRadius || radius > donutOuterRadius) return undefined;
  return (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1 * 100;
}

export function AnalyticsRanking({ metrics, loading }: { metrics: UtilizationMetric[]; loading: boolean }) {
  const eligible = metrics.flatMap(metric => metric.utilizationPercent === null ? [] : [{
    id: metric.resource.id, label: metric.resource.name, value: metric.utilizationPercent,
  }]);
  const rows = eligible.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)).slice(0, 6);
  return <FigureBars rows={rows} loading={loading} scale={100} suffix="%" empty="No resources with configured operating time." />;
}

export function WeekdayFigure({ points, loading }: { points: BookingTrendPoint[]; loading: boolean }) {
  const reduced = useWorkspaceReducedMotion();
  const selection = useChartSelection<string>(points);
  if (!loading && !points.length) return <p className="analytics-figure-empty">No daily booking data for this period.</p>;

  const series = statuses.filter(status => status.key !== 'cancelledCount');
  const counts = dayNames.map(label => ({ label, confirmedCount: 0, completedCount: 0 }));
  for (const point of points) {
    const weekday = (new Date(point.date).getUTCDay() + 6) % 7;
    counts[weekday].confirmedCount += point.confirmedCount;
    counts[weekday].completedCount += point.completedCount;
  }
  const days = counts.map(day => ({ ...day, total: day.confirmedCount + day.completedCount }));
  const peak = Math.max(...days.map(day => day.total));
  const tickStep = Math.max(1, Math.ceil(peak / 4));
  const ticks = [4, 3, 2, 1, 0].map(step => step * tickStep);
  const axisMax = ticks[0];
  const selectedDay = loading ? undefined : days.find(day => day.label === selection.active);

  return <figure className="analytics-weekday" aria-label="Booking counts by weekday" aria-busy={loading}
    data-reduced-motion={reduced} onKeyDown={selection.dismissOnEscape}>
    <figcaption className="analytics-legend">
      {series.map(status => <span key={status.key}>
        <i className="analytics-legend-key" style={{ background: status.color }} aria-hidden="true" /> {status.label}
      </span>)}
    </figcaption>
    <div className="analytics-weekday-plot">
      <ChartTooltip anchor={selectedDay ? {
        x: (dayNames.indexOf(selectedDay.label) + .5) / dayNames.length * 100,
        y: 1 - selectedDay.total / axisMax,
      } : { x: 0, y: 0 }}
        detail={selectedDay && {
          title: selectedDay.label,
          total: selectedDay.total,
          rows: series.map(status => ({ ...status, count: selectedDay[status.key] })),
        }} />
      <div className="analytics-weekday-axis" aria-hidden="true">
        {ticks.map(tick => <span key={tick}>{loading ? null : number.format(tick)}</span>)}
      </div>
      <div className="analytics-weekday-columns">
        <div className="analytics-weekday-grid" aria-hidden="true">
          {ticks.map(tick => <span key={tick} />)}
        </div>
        {loading ? <div className="analytics-weekday-days" aria-hidden="true">
          {dayNames.map((label, index) => <div className="analytics-weekday-day" key={label}>
            <span className="analytics-weekday-label">{label}</span>
            <div className="analytics-weekday-stack analytics-weekday-placeholder"
              style={{ height: `${[42, 63, 51, 74, 59, 37, 48][index]}%` }} />
          </div>)}
        </div> : <ol className="analytics-weekday-days" role="list">
          {days.map(day => <li key={day.label}>
            <button type="button" className="analytics-weekday-day analytics-weekday-target"
              data-muted={Boolean(selectedDay && selectedDay !== day)} {...selection.itemProps(day.label)}>
              <span className="analytics-weekday-label">{day.label}</span>
              <span className="analytics-weekday-stack" style={{ height: `${day.total / axisMax * 100}%` }}>
                <strong className="analytics-weekday-total">{number.format(day.total)}</strong>
                <span className="sr-only"> ({number.format(day.confirmedCount)} confirmed, {number.format(day.completedCount)} completed)</span>
                {series.filter(status => day[status.key] > 0).map(status => (
                  <span key={status.key} className="analytics-weekday-segment" aria-hidden="true"
                    style={{ height: `${day[status.key] / day.total * 100}%`, background: status.color }} />
                ))}
              </span>
            </button>
          </li>)}
        </ol>}
      </div>
    </div>
  </figure>;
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
