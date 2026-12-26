import { useEffect, useMemo, useState } from 'react';
import {
  Armchair,
  ArrowUpRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Plus,
} from 'lucide-react';
import { motion } from 'motion/react';
import { Link, useOutletContext } from 'react-router-dom';
import type { WorkspaceContext } from '@/components/layout/AppLayout';
import { Reveal } from '@/components/layout/WorkspaceMotion';
import { WorkspaceSelection } from '@/components/layout/WorkspaceSelection';
import { useAuth } from '@/context/AuthContext';
import { businessDate, businessTime, dateAfter } from '@/lib/bookingTime';
import { collectPages } from '@/lib/collectPages';
import { screenCache } from '@/lib/screenCache';
import { workspaceMotion } from '@/lib/workspaceMotion';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { listBookings, type BookingRecord } from '@/services/bookingApi';
import type { ResourceType } from '@/types/api';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const shortWeekdayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });

type TypeFilter = 'ALL' | ResourceType;

const TYPE_OPTIONS: { key: TypeFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'ROOM', label: 'Rooms' },
  { key: 'DESK', label: 'Desks' },
  { key: 'EQUIPMENT', label: 'Equipment' },
];

const TYPE_META: Record<ResourceType, { label: string; icon: typeof Building2 }> = {
  ROOM: { label: 'Room', icon: Building2 },
  DESK: { label: 'Desk', icon: Armchair },
  EQUIPMENT: { label: 'Equipment', icon: Monitor },
};

function monthAfter(month: string, offset: number) {
  const date = new Date(month);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}

function formatDuration(startTime: string, endTime: string) {
  const minutes = Math.round((Date.parse(endTime) - Date.parse(startTime)) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) return '';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function MyCalendar() {
  const { user } = useAuth();
  const { bookingRevision = 0, refreshRevision = 0, onOpenBookingModal } = useOutletContext<WorkspaceContext>();
  const reduced = useWorkspaceReducedMotion();
  const today = businessDate();
  const [selected, setSelected] = useState(today);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; bookings?: BookingRecord[] }>();
  const userId = user?.id;
  const monthPrefix = selected.slice(0, 7);
  const month = `${monthPrefix}-01`;
  const nextMonth = monthAfter(month, 1);
  const firstDay = dateAfter(month, -((new Date(month).getUTCDay() + 6) % 7));
  const lastOfMonth = dateAfter(nextMonth, -1);
  const afterGrid = dateAfter(lastOfMonth, 7 - ((new Date(lastOfMonth).getUTCDay() + 6) % 7));

  const next7End = dateAfter(today, 7);
  const queryStart = firstDay < today ? firstDay : today;
  const queryEnd = afterGrid > next7End ? afterGrid : next7End;

  const calendarDays: string[] = [];
  for (let day = firstDay; day < afterGrid; day = dateAfter(day, 1)) calendarDays.push(day);

  const cacheKey = `calendar:${JSON.stringify([userId, queryStart, queryEnd])}`;
  const key = JSON.stringify([userId, queryStart, queryEnd, bookingRevision, refreshRevision, reload]);
  const cachedBookings = bookingRevision === 0 && refreshRevision === 0 && reload === 0
    ? screenCache.get<BookingRecord[]>(cacheKey)
    : undefined;
  const current = result?.key === key ? result : cachedBookings ? { key, bookings: cachedBookings } : undefined;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    collectPages(page => listBookings({
      userId, page, size: 100, sort: 'startTime,asc',
      from: new Date(`${queryStart}T00:00:00+07:00`).toISOString(),
      to: new Date(`${queryEnd}T00:00:00+07:00`).toISOString(),
    }), () => active).then(bookings => {
      if (!active) return;
      const owned = bookings.filter(booking => booking.user.id === userId);
      screenCache.set(cacheKey, owned);
      setResult({ key, bookings: owned });
    }).catch(() => {
      if (active) setResult({ key });
    });
    return () => { active = false; };
  }, [key, cacheKey, queryStart, queryEnd, userId]);

  const filteredBookings = useMemo(() => {
    const all = current?.bookings ?? [];
    if (typeFilter === 'ALL') return all;
    return all.filter(booking => booking.resource.type === typeFilter);
  }, [current?.bookings, typeFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, BookingRecord[]>();
    for (const booking of filteredBookings) {
      const day = businessDate(new Date(booking.startTime));
      const existing = map.get(day);
      if (existing) existing.push(booking);
      else map.set(day, [booking]);
    }
    return map;
  }, [filteredBookings]);

  const monthCount = useMemo(
    () => filteredBookings.filter(booking => businessDate(new Date(booking.startTime)).startsWith(monthPrefix)).length,
    [filteredBookings, monthPrefix],
  );

  const agenda = grouped.get(selected) ?? [];

  const next7Days = useMemo(() => {
    const days: { day: string; label: string; count: number }[] = [];
    for (let offset = 0; offset < 7; offset += 1) {
      const day = dateAfter(today, offset);
      const activeCount = (grouped.get(day) ?? []).filter(b => b.status !== 'CANCELLED').length;
      days.push({
        day,
        label: offset === 0 ? 'Today' : shortWeekdayLabel.format(new Date(`${day}T00:00:00Z`)),
        count: activeCount,
      });
    }
    return days;
  }, [grouped, today]);

  const next7Total = next7Days.reduce((sum, item) => sum + item.count, 0);
  const next7Max = Math.max(1, ...next7Days.map(item => item.count));
  const selectedDayTitle = selected === today ? 'Today' : shortDayLabel.format(new Date(`${selected}T00:00:00Z`));
  const selectedFullDate = dayLabel.format(new Date(`${selected}T00:00:00Z`));

  return (
    <section className="planner-page">
      <div className="planner-heading"><h1>My calendar</h1><p>See your reservations by day.</p></div>
      <div className="calendar-layout">
        <Reveal className="planner-surface calendar-board">
          <div className="calendar-head">
            <div className="calendar-head-title">
              <h2>{monthLabel.format(new Date(`${month}T00:00:00Z`))}</h2>
              {current?.bookings && (
                <p className="tabular-nums">
                  {monthCount} {monthCount === 1 ? 'reservation' : 'reservations'} this month
                </p>
              )}
            </div>
            <div className="calendar-nav">
              <button
                type="button"
                className="calendar-nav-arrow"
                aria-label="Previous month"
                onClick={() => setSelected(monthAfter(month, -1))}
              >
                <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="calendar-nav-today"
                onClick={() => setSelected(today)}
              >
                Today
              </button>
              <button
                type="button"
                className="calendar-nav-arrow"
                aria-label="Next month"
                onClick={() => setSelected(nextMonth)}
              >
                <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="calendar-filters">
            <WorkspaceSelection
              label="Filter reservations by space type"
              value={typeFilter}
              onChange={setTypeFilter}
              options={TYPE_OPTIONS}
            />
          </div>

          <div className="calendar-grid" aria-busy={!current}>
            {WEEKDAYS.map(day => <div key={day} className="calendar-weekday">{day}</div>)}
            {calendarDays.map(day => {
              const events = grouped.get(day) ?? [];
              const inMonth = day.startsWith(monthPrefix);
              const isPast = day < today && inMonth;
              return (
                <button
                  type="button"
                  key={day}
                  className="calendar-day"
                  aria-label={dayLabel.format(new Date(`${day}T00:00:00Z`)) + (current?.bookings
                    ? `, ${events.length} ${events.length === 1 ? 'reservation' : 'reservations'}` : '')}
                  data-muted={!inMonth}
                  data-past={isPast || undefined}
                  aria-current={day === today ? 'date' : undefined}
                  aria-pressed={day === selected}
                  onClick={() => setSelected(day)}
                >
                  <span className="calendar-number">{Number(day.slice(-2))}</span>
                  {!current && <span className="motion-placeholder" aria-hidden="true" />}
                  {events.slice(0, 3).map(event => (
                    <span
                      className="calendar-event"
                      data-status={event.status}
                      data-type={event.resource.type}
                      key={event.id}
                      title={`${businessTime(event.startTime)} · ${event.resource.name}${event.status === 'CANCELLED' ? ' (Cancelled)' : ''}`}
                    >
                      {businessTime(event.startTime)} {event.resource.name}
                    </span>
                  ))}
                  {events.length > 3 && <span className="calendar-more">+{events.length - 3} more</span>}
                </button>
              );
            })}
          </div>
        </Reveal>

        <div className="calendar-rail">
          <Reveal as="aside" index={1} className="planner-surface calendar-agenda" aria-label={selectedFullDate}>
            <div className="calendar-agenda-head">
              <div>
                <h2 id="agenda-title">{selectedDayTitle}</h2>
                <p>{selectedFullDate}</p>
              </div>
              <motion.button
                type="button"
                className="calendar-reserve-btn"
                onClick={() => onOpenBookingModal()}
                whileTap={reduced ? undefined : { scale: workspaceMotion.pressScale }}
                transition={workspaceMotion.pressSpring}
              >
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                <span>New reservation</span>
              </motion.button>
            </div>

            {!current && (
              <>
                <p role="status" className="sr-only">Loading reservations…</p>
                <div className="planner-message" aria-hidden="true">
                  <span className="motion-placeholder" />
                  <span className="motion-placeholder mt-2" />
                </div>
              </>
            )}
            {current && !current.bookings && (
              <p role="alert" className="planner-message">
                Could not load reservations. <button type="button" onClick={() => setReload(value => value + 1)}>Retry</button>
              </p>
            )}
            {current?.bookings && !agenda.length && (
              <p className="planner-message calendar-empty">No reservations for this day.</p>
            )}
            {agenda.length > 0 && (
              <ul className="agenda-list">
                {agenda.map(booking => {
                  const meta = TYPE_META[booking.resource.type] ?? TYPE_META.ROOM;
                  const TypeIcon = meta.icon;
                  const duration = formatDuration(booking.startTime, booking.endTime);
                  const isCancelled = booking.status === 'CANCELLED';
                  const locationNote = booking.resource.zone
                    ? `${booking.resource.zone.building} · ${booking.resource.zone.floor}`
                    : null;
                  return (
                    <li key={booking.id} className="agenda-item" data-status={booking.status}>
                      <div className="agenda-time">
                        <time dateTime={booking.startTime}>{businessTime(booking.startTime)}</time>
                        {duration && <span>{duration}</span>}
                      </div>
                      <div className="agenda-detail">
                        <div className="agenda-badges">
                          <span className="agenda-type-pill" data-type={booking.resource.type} data-status={booking.status}>
                            {meta.label}
                          </span>
                          {booking.status !== 'CONFIRMED' && (
                            <span className="agenda-status" data-status={booking.status}>
                              {booking.status.toLowerCase()}
                            </span>
                          )}
                        </div>
                        <div className="agenda-resource-row">
                          <span className="agenda-resource-icon" aria-hidden="true">
                            <TypeIcon size={14} strokeWidth={1.75} />
                          </span>
                          <Link
                            className="agenda-resource-link"
                            data-cancelled={isCancelled || undefined}
                            to={`/resources/${booking.resource.id}`}
                          >
                            {booking.resource.name}
                          </Link>
                        </div>
                        {(booking.purpose || locationNote) && (
                          <p className="agenda-meta">
                            {booking.purpose || locationNote}
                          </p>
                        )}
                      </div>
                      <Link
                        className="agenda-jump"
                        to={`/resources/${booking.resource.id}`}
                        aria-label={`Open ${booking.resource.name}`}
                      >
                        <ArrowUpRight size={15} strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="calendar-agenda-footer">
              <Link className="calendar-manage-link" to="/my-bookings">
                <span>Manage bookings</span>
                <ArrowUpRight size={14} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </Reveal>

          <Reveal as="aside" index={2} className="planner-surface calendar-next7" aria-labelledby="next7-title">
            <div className="calendar-next7-head">
              <h2 id="next7-title">Next 7 days</h2>
              <span className="calendar-next7-total tabular-nums">{current?.bookings ? next7Total : '—'}</span>
            </div>
            <ul className="calendar-next7-list">
              {next7Days.map(item => {
                const ratio = item.count > 0 ? item.count / next7Max : 0;
                const active = item.day === selected;
                return (
                  <li key={item.day}>
                    <button
                      type="button"
                      className="calendar-next7-row"
                      aria-pressed={active}
                      aria-label={`${item.label}, ${dayLabel.format(new Date(`${item.day}T00:00:00Z`))}, ${item.count} ${item.count === 1 ? 'reservation' : 'reservations'}`}
                      onClick={() => setSelected(item.day)}
                    >
                      <span className="calendar-next7-day">{item.label}</span>
                      <span className="calendar-next7-track" aria-hidden="true">
                        <motion.span
                          className="calendar-next7-fill"
                          initial={reduced ? { scaleX: ratio } : { scaleX: 0 }}
                          animate={{ scaleX: ratio }}
                          transition={{
                            duration: reduced ? 0 : workspaceMotion.chart,
                            ease: workspaceMotion.enterEase,
                          }}
                        />
                      </span>
                      <span className="calendar-next7-count tabular-nums">{item.count}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
