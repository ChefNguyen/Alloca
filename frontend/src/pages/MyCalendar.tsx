import { useEffect, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Link, useOutletContext } from 'react-router-dom';
import type { WorkspaceContext } from '@/components/layout/AppLayout';
import { Reveal } from '@/components/layout/WorkspaceMotion';
import { useAuth } from '@/context/AuthContext';
import { businessDate, businessTime, dateAfter } from '@/lib/bookingTime';
import { collectPages } from '@/lib/collectPages';
import { listBookings, type BookingRecord } from '@/services/bookingApi';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

function monthAfter(month: string, offset: number) {
  const date = new Date(month);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
}

export function MyCalendar() {
  const { user } = useAuth();
  const { bookingRevision = 0, onOpenBookingModal } = useOutletContext<WorkspaceContext>();
  const today = businessDate();
  const [selected, setSelected] = useState(today);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; bookings?: BookingRecord[] }>();
  const userId = user?.id;
  const month = selected.slice(0, 7) + '-01';
  const nextMonth = monthAfter(month, 1);
  const firstDay = dateAfter(month, -((new Date(month).getUTCDay() + 6) % 7));
  const lastOfMonth = dateAfter(nextMonth, -1);
  const afterGrid = dateAfter(lastOfMonth, 7 - ((new Date(lastOfMonth).getUTCDay() + 6) % 7));
  const calendarDays = [];
  for (let day = firstDay; day < afterGrid; day = dateAfter(day, 1)) calendarDays.push(day);
  const key = JSON.stringify([userId, firstDay, afterGrid, bookingRevision, reload]);
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    collectPages(page => listBookings({
      userId, page, size: 100, sort: 'startTime,asc',
      from: new Date(firstDay + 'T00:00:00+07:00').toISOString(),
      to: new Date(afterGrid + 'T00:00:00+07:00').toISOString(),
    }), () => active).then(bookings => {
      if (active) setResult({ key, bookings: bookings.filter(booking => booking.user.id === userId) });
    }).catch(() => {
      if (active) setResult({ key });
    });
    return () => { active = false; };
  }, [key, firstDay, afterGrid, userId]);

  const grouped = new Map<string, BookingRecord[]>();
  for (const booking of current?.bookings ?? []) {
    const day = businessDate(new Date(booking.startTime));
    grouped.set(day, [...(grouped.get(day) ?? []), booking]);
  }
  const agenda = grouped.get(selected) ?? [];

  return (
    <section className="planner-page">
      <div className="planner-heading"><h1>My calendar</h1><p>See your reservations by day.</p></div>
      <div className="calendar-layout">
        <Reveal className="planner-surface">
          <div className="planner-toolbar">
            <h2>{monthLabel.format(new Date(month))}</h2>
            <div className="planner-controls">
              <button type="button" aria-label="Previous month" onClick={() => setSelected(monthAfter(month, -1))}><ChevronLeft size={18} /></button>
              <button type="button" onClick={() => setSelected(today)}>Today</button>
              <button type="button" aria-label="Next month" onClick={() => setSelected(nextMonth)}><ChevronRight size={18} /></button>
            </div>
          </div>
          <div className="calendar-grid" aria-busy={!current}>
            {WEEKDAYS.map(day => <div key={day} className="calendar-weekday">{day}</div>)}
            {calendarDays.map(day => {
              const events = grouped.get(day) ?? [];
              return <button type="button" key={day} className="calendar-day"
                aria-label={dayLabel.format(new Date(day)) + (current?.bookings
                  ? `, ${events.length} ${events.length === 1 ? 'reservation' : 'reservations'}` : '')}
                data-muted={!day.startsWith(month.slice(0, 7))} aria-current={day === today ? 'date' : undefined}
                aria-pressed={day === selected} onClick={() => setSelected(day)}>
                <span className="calendar-number">{Number(day.slice(-2))}</span>
                {!current && <span className="motion-placeholder" aria-hidden="true" />}
                {events.slice(0, 2).map(event => <span className="calendar-event" data-status={event.status} key={event.id}>
                  {businessTime(event.startTime)} · {event.resource.name}
                </span>)}
                {events.length > 2 && <span className="calendar-more">+{events.length - 2}</span>}
              </button>;
            })}
          </div>
        </Reveal>
        <Reveal as="aside" index={1} className="planner-surface calendar-agenda" aria-labelledby="agenda-title">
          <div className="planner-toolbar"><div><h2 id="agenda-title">{dayLabel.format(new Date(selected))}</h2>
            {current?.bookings && <p>{agenda.length} {agenda.length === 1 ? 'reservation' : 'reservations'}</p>}</div>
            <CalendarDays size={19} aria-hidden="true" />
          </div>
          {!current && <><p role="status" className="sr-only">Loading reservations…</p>
            <div className="planner-message" aria-hidden="true"><span className="motion-placeholder" /><span className="motion-placeholder mt-2" /></div></>}
          {current && !current.bookings && <p role="alert" className="planner-message">Could not load reservations. <button type="button" onClick={() => setReload(value => value + 1)}>Retry</button></p>}
          {current?.bookings && !agenda.length && <p className="planner-message">No reservations for this day.</p>}
          {agenda.length > 0 && <Reveal as="ul" index={1} className="agenda-list">
            {agenda.map(booking => <li key={booking.id}>
              <time dateTime={booking.startTime}>{businessTime(booking.startTime)}–{businessTime(booking.endTime)}</time>
              <Link to={'/resources/' + booking.resource.id}>{booking.resource.name}</Link>
              {booking.purpose && <p>{booking.purpose}</p>}
              <span className="agenda-status" data-status={booking.status}>{booking.status.toLowerCase()}</span>
            </li>)}
          </Reveal>}
          <div className="calendar-agenda-actions">
            <Link className="planner-button" to="/my-bookings">Manage bookings</Link>
            <button type="button" className="planner-button" onClick={() => onOpenBookingModal()}>New reservation</button>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
