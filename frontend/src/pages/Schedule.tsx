import { WorkspaceDate, WorkspaceSelect } from '@/components/layout/WorkspaceFields';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FilterX, Plus, Search } from 'lucide-react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { motion } from 'motion/react';
import { useWorkspaceReducedMotion } from '@/lib/workspaceMotionPreference';
import { Link, useOutletContext } from 'react-router-dom';
import type { WorkspaceContext } from '@/components/layout/AppLayout';
import { ReservedSlot } from '@/components/booking/ReservedSlot';
import { Reveal } from '@/components/layout/WorkspaceMotion';
import { businessDate, businessTime, dateAfter } from '@/lib/bookingTime';
import { cardDelay, workspaceMotion } from '@/lib/workspaceMotion';
import { collectPages } from '@/lib/collectPages';
import { screenCache } from '@/lib/screenCache';
import { getAvailability, listBookings, type Availability, type BookingRecord } from '@/services/bookingApi';
import { listDepartments, listResources, listZones } from '@/services/resourceApi';
import type { Department, Resource, ResourceType, Zone } from '@/types/api';

const PAGE_SIZE = 12;
const SLOT_MILLIS = 30 * 60_000;
const TYPE_LABELS: Record<ResourceType, string> = { ROOM: 'Room', DESK: 'Desk', EQUIPMENT: 'Equipment' };

type Row = { resource: Resource; availability?: Availability };
type ScheduleResult = { key: string; rows: Row[]; last: boolean; error?: boolean };
type ScheduleFilters = {
  date: string;
  name: string;
  zone: string;
  type: ResourceType | '';
  departmentId: string;
  capacity: string;
};

const dateLabel = (date: string) => new Intl.DateTimeFormat('en-GB', {
  weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
}).format(new Date(date));

const minuteOfDay = (time: string) => {
  const [hour, minute] = businessTime(time).split(':').map(Number);
  return hour * 60 + minute;
};

function scheduleColumns(date: string, rows: Row[]) {
  const windows = rows.flatMap(row => row.availability?.operatingWindows ?? []);
  const start = Math.min(7 * 60, ...windows.map(window => Math.floor(minuteOfDay(window.startTime) / 30) * 30));
  const midnight = Date.parse(date + 'T00:00:00+07:00');
  const end = Math.max(19 * 60, ...windows.map(window => Math.ceil((Date.parse(window.endTime) - midnight) / 1_800_000) * 30));
  return Array.from({ length: (end - start) / 30 }, (_, index) => midnight + (start + index * 30) * 60_000);
}

function NextAvailability({ rows, date, finalDay, onSelect }: {
  rows: Row[]; date: string; finalDay: string; onSelect: (date: string) => void;
}) {
  const [cursor, setCursor] = useState(date);
  const [loadedAt] = useState(Date.now);
  const [state, setState] = useState<'idle' | 'searching' | 'error'>('idle');
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const resources = rows.filter(row => row.availability?.resourceStatus === 'AVAILABLE');
  if (!resources.length || resources.some(row => row.availability!.availableSlots.length)) return null;

  const windows = resources.flatMap(row => row.availability!.operatingWindows);
  const closed = windows.length > 0 && windows.every(window => Date.parse(window.endTime) <= loadedAt);
  const searching = state === 'searching';
  const exhausted = cursor >= finalDay;
  const message = state === 'error' ? 'Could not check the next day. Try again.'
    : exhausted ? 'No openings on this page through the end of the booking window.'
    : searching ? 'Checking upcoming availability…'
    : cursor !== date ? `No openings on this page through ${dateLabel(cursor)}.`
    : closed ? 'Booking hours have ended for today. Find a later date for these resources.'
    : 'No free slots on this page for the selected date.';

  const search = async () => {
    setState('searching');
    let checked = cursor;
    for (let i = 0; i < 7 && checked < finalDay; i++) {
      const next = dateAfter(checked, 1);
      const results = await Promise.allSettled(resources.map(({ resource }) => getAvailability(resource.id, next)));
      if (!active.current) return;
      if (results.some(r => r.status === 'fulfilled' && r.value.resourceStatus === 'AVAILABLE' && r.value.availableSlots.length)) {
        onSelect(next);
        return;
      }
      if (results.some(r => r.status === 'rejected')) {
        setCursor(checked);
        setState('error');
        return;
      }
      checked = next;
    }
    setCursor(checked);
    setState('idle');
  };

  return <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--ws-accent-wash)] px-4 py-3 text-sm">
    <span role="status">{message}</span>
    {!exhausted && <button type="button" className="planner-button inline-flex items-center gap-1"
      onClick={search} disabled={searching}>
      {searching ? 'Searching…' : state === 'error' ? 'Retry search' : cursor === date ? 'Find next available day' : 'Search further'}
      <ChevronRight size={15} aria-hidden="true" />
    </button>}
  </div>;
}

export function Schedule() {
  const reduced = useWorkspaceReducedMotion();
  const { bookingRevision = 0, refreshRevision = 0, onOpenBookingModal } = useOutletContext<WorkspaceContext>();
  const today = businessDate();
  const finalDay = dateAfter(today, 30);
  const defaults: ScheduleFilters = { date: today, name: '', zone: '', type: 'ROOM', departmentId: '', capacity: '' };
  const [draft, setDraft] = useState(defaults);
  const [filters, setFilters] = useState(defaults);
  const { date, name, zone, type, departmentId, capacity } = filters;
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [zones, setZones] = useState<Zone[]>(() => screenCache.get<Zone[]>('schedule:zones') ?? []);
  const [departments, setDepartments] = useState<Department[] | null | undefined>(() => screenCache.get<Department[]>('schedule:departments'));
  const [result, setResult] = useState<ScheduleResult>();
  const [visibleBookings, setVisibleBookings] = useState<{ key: string; items: BookingRecord[] }>();
  const cacheScope = JSON.stringify([date, name, zone, type, departmentId, capacity, page]);
  const gridCacheKey = `schedule:grid:${cacheScope}`;
  const bookingsCacheKey = `schedule:bookings:${date}`;
  const key = JSON.stringify([date, name, zone, type, departmentId, capacity, page, bookingRevision, refreshRevision, reload]);
  const allowCache = bookingRevision === 0 && refreshRevision === 0 && reload === 0;
  const cachedGrid = allowCache ? screenCache.get<{ rows: Row[]; last: boolean }>(gridCacheKey) : undefined;
  const current = result?.key === key ? result : cachedGrid ? { key, ...cachedGrid } : undefined;

  useEffect(() => {
    let active = true;
    listZones().then(value => { if (active) { screenCache.set('schedule:zones', value); setZones(value); } }).catch(() => {});
    listDepartments().then(value => { if (active) { screenCache.set('schedule:departments', value); setDepartments(value); } }).catch(() => { if (active) setDepartments(null); });
    return () => { active = false; };
  }, [refreshRevision]);

  useEffect(() => {
    let active = true;
    listResources({
      page, size: PAGE_SIZE, sort: 'name,asc', q: name || undefined, type: type || undefined,
      zoneId: zone || undefined, departmentId: departmentId || undefined, minCapacity: Number(capacity) || undefined,
    }).then(async response => {
      if (!active) return;
      const rows = await Promise.all(response.items.map(async resource => {
        if (resource.status === 'SUSPENDED') return { resource };
        try {
          return { resource, availability: await getAvailability(resource.id, date) };
        } catch {
          return { resource };
        }
      }));
      if (active) {
        screenCache.set(gridCacheKey, { rows, last: response.page.last });
        setResult({ key, rows, last: response.page.last });
      }
    }).catch(() => {
      if (active) setResult({ key, rows: [], last: true, error: true });
    });
    return () => { active = false; };
  }, [key, gridCacheKey, date, name, zone, type, departmentId, capacity, page]);

  // The bookings API applies the caller's scope: admins see all, managers their department, employees their own.
  const bookingsKey = JSON.stringify([date, bookingRevision, refreshRevision, reload]);
  useEffect(() => {
    let active = true;
    collectPages(page => listBookings({
      page, size: 100, status: 'CONFIRMED',
      from: new Date(date + 'T00:00:00+07:00').toISOString(),
      to: new Date(dateAfter(date, 1) + 'T00:00:00+07:00').toISOString(),
    }), () => active).then(items => {
      if (active) {
        screenCache.set(bookingsCacheKey, items);
        setVisibleBookings({ key: bookingsKey, items });
      }
    }).catch(() => {
      if (active) setVisibleBookings({ key: bookingsKey, items: [] });
    });
    return () => { active = false; };
  }, [bookingsKey, bookingsCacheKey, date]);
  const cachedBookings = allowCache ? screenCache.get<BookingRecord[]>(bookingsCacheKey) : undefined;
  const ownerBookings = visibleBookings?.key === bookingsKey ? visibleBookings.items : (cachedBookings ?? []);

  const goToDate = (nextDate: string) => {
    setDraft(previous => ({ ...previous, date: nextDate }));
    setFilters(previous => ({ ...previous, date: nextDate }));
    setPage(0);
  };

  const rows = current?.rows ?? [];
  const columns = scheduleColumns(date, rows);
  const zonesById = new Map(zones.map(item => [item.id, item]));
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const id = row.resource.zone?.id ?? '';
    groups.set(id, [...(groups.get(id) ?? []), row]);
  }
  const failedRows = rows.some(({ resource, availability }) => resource.status !== 'SUSPENDED' && !availability);

  return (
    <section className="planner-page">
      <Reveal className="planner-surface">
        <form className="schedule-filters" aria-label="Schedule filters" onSubmit={event => {
          event.preventDefault();
          setFilters({ ...draft, name: draft.name.trim() });
          setPage(0);
          setReload(value => value + 1);
        }}>
          <label>Location<WorkspaceSelect aria-label="Location" value={draft.zone} onChange={event => setDraft({ ...draft, zone: event.target.value })}>
            <option value="">All zones</option>
            {zones.map(item => <option key={item.id} value={item.id}>{item.name} · {item.building}</option>)}
          </WorkspaceSelect></label>
          <label>Name<input type="search" placeholder="Resource name" value={draft.name}
            onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
          <label>Resource type<WorkspaceSelect aria-label="Resource type" value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as ResourceType | '' })}>
            <option value="">All types</option>
            {Object.entries(TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </WorkspaceSelect></label>
          <label>Category<WorkspaceSelect aria-label="Category" value={draft.departmentId} disabled={!departments}
            onChange={event => setDraft({ ...draft, departmentId: event.target.value })}>
            <option value="">{departments === undefined ? 'Loading categories…' : departments === null ? 'Categories unavailable' : 'All categories'}</option>
            {departments?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </WorkspaceSelect></label>
          <label>Date<WorkspaceDate aria-label="Date" required min={today} max={finalDay} value={draft.date}
            onChange={event => setDraft({ ...draft, date: event.target.value })} /></label>
          <label>Capacity<input type="number" min="0" step="1" placeholder="Any" value={draft.capacity}
            onChange={event => setDraft({ ...draft, capacity: event.target.value })} /></label>
          <div className="schedule-filter-actions">
            <button className="workspace-primary" type="submit"><Search size={16} aria-hidden="true" /> Search</button>
            <button className="planner-button" type="button" onClick={() => { setDraft(defaults); setFilters(defaults); setPage(0); }}>
              <FilterX size={16} aria-hidden="true" /> Clear filters
            </button>
          </div>
        </form>
        <div className="planner-toolbar">
          <div><h2>{dateLabel(date)}</h2><p>ICT · 30-minute slots</p></div>
          <div className="planner-controls">
            <button type="button" aria-label="Previous day" disabled={date <= today}
              onClick={() => goToDate(dateAfter(date, -1))}><ChevronLeft size={18} /></button>
            <button type="button" onClick={() => goToDate(today)}>Today</button>
            <button type="button" aria-label="Next day" disabled={date >= finalDay}
              onClick={() => goToDate(dateAfter(date, 1))}><ChevronRight size={18} /></button>
          </div>
        </div>
        {!current && <p role="status" className="sr-only">Loading availability…</p>}
        {current?.error && <p role="alert" className="planner-message">Could not load resources. <button type="button" onClick={() => setReload(value => value + 1)}>Retry</button></p>}
        {current && !current.error && !rows.length && <p className="planner-message">No resources match these filters.</p>}
        {(rows.length > 0 || !current) && <>
          <p className="schedule-legend"><span><i data-slot="open" /> Free to book</span><span><i data-slot="reserved" /> Reserved</span><span><i data-slot="busy" /> Unavailable</span><span><i data-slot="suspended" /> Suspended</span><span><i data-slot="closed" /> Outside operating hours</span></p>
          {failedRows && <p role="alert" className="planner-message">Availability could not be loaded for some resources. <button type="button" onClick={() => setReload(value => value + 1)}>Retry availability</button></p>}
          {!failedRows && rows.length > 0 && <NextAvailability key={key} rows={rows} date={date} finalDay={finalDay}
            onSelect={next => {
              setDraft(previous => ({ ...previous, date: next }));
              setFilters(previous => ({ ...previous, date: next }));
            }} />}
          <div className="schedule-scroll" tabIndex={0} role="region" aria-label="Resource availability timeline" aria-busy={!current}>
            <Tooltip.Provider delayDuration={200}>
            <table className="schedule-table">
              <thead><tr><th scope="col">Resource</th>{columns.map(time => <th key={time} scope="col">{businessTime(new Date(time).toISOString())}</th>)}</tr></thead>
              {!current && <tbody aria-hidden="true">
                <tr className="schedule-zone"><th><span className="motion-placeholder" /></th><td colSpan={columns.length} /></tr>
                {Array.from({ length: result?.rows.length || 6 }, (_, index) => <tr key={index}>
                  <th><span className="motion-placeholder" /></th>
                  {columns.map(time => <td key={time} className="schedule-placeholder-cell" />)}
                </tr>)}
              </tbody>}
              {[...groups.entries()].map(([id, entries], index) => {
                const location = entries[0].resource.zone;
                return <motion.tbody key={id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  transition={{ duration: reduced ? workspaceMotion.reduced : workspaceMotion.card,
                    delay: reduced ? 0 : cardDelay(index), ease: workspaceMotion.enterEase }}>
                  <tr className="schedule-zone"><th scope="rowgroup">{location ? location.name : 'Unassigned zone'}</th>
                    <td colSpan={columns.length}>{location && [location.building, location.floor].filter(Boolean).join(' · ')}</td>
                  </tr>
                  {entries.map(({ resource, availability }) => {
                    const free = new Map(availability?.availableSlots.map(slot => [Date.parse(slot.startTime), slot]));
                    const reservations = (availability?.reservedSlots ?? []).map(slot => ({
                      slot, start: Date.parse(slot.startTime), end: Date.parse(slot.endTime),
                    }));
                    const resourceZone = resource.type === 'ROOM' && resource.zone ? zonesById.get(resource.zone.id) : undefined;
                    return <tr key={resource.id}>
                      <th scope="row"><Link to={'/resources/' + resource.id}>{resource.name}</Link>
                        <small>{TYPE_LABELS[resource.type]} · {resource.capacity} {resource.capacity === 1 ? 'seat' : 'seats'}</small></th>
                      {!availability
                        ? <td colSpan={columns.length} className="schedule-row-message" data-slot={resource.status === 'SUSPENDED' ? 'suspended' : undefined}>
                          {resource.status === 'SUSPENDED' ? 'Resource suspended' : 'Availability unavailable'}
                        </td>
                        : columns.map((time, index) => {
                          const reservation = reservations.find(({ start, end }) => start < time + SLOT_MILLIS && end > time);
                          if (reservation) {
                            if (index > 0 && reservation.start < time) return null;
                            const span = Math.min(columns.length - index, Math.ceil((reservation.end - time) / SLOT_MILLIS));
                            const owner = ownerBookings.find(booking => booking.resource.id === resource.id
                              && Date.parse(booking.startTime) < reservation.end && Date.parse(booking.endTime) > reservation.start)?.user;
                            return <td key={time} colSpan={span} data-slot="reserved">
                              <ReservedSlot resource={resource} slot={reservation.slot} typeLabel={TYPE_LABELS[resource.type]} zone={resourceZone} owner={owner} />
                            </td>;
                          }
                          const slot = availability.resourceStatus === 'AVAILABLE' ? free.get(time) : undefined;
                          const busy = availability.operatingWindows.some(window =>
                            Date.parse(window.startTime) <= time && Date.parse(window.endTime) >= time + SLOT_MILLIS);
                          const status = slot ? 'open' : busy ? 'busy' : 'closed';
                          return <td key={time} data-slot={status}>{slot
                            ? <button type="button" aria-label={'Book ' + resource.name + ' at ' + businessTime(slot.startTime)}
                              onClick={() => onOpenBookingModal({ resourceId: resource.id, resource, date, ...slot })}><Plus size={14} /></button>
                            : busy
                              ? <span className="schedule-unavailable"><span aria-hidden="true">–</span><span className="sr-only">Unavailable</span></span>
                              : <span className="sr-only">Outside operating hours</span>}</td>;
                        })}
                    </tr>;
                  })}
                </motion.tbody>;
              })}
            </table>
            </Tooltip.Provider>
          </div>
        </>}
        {current && !current.error && (page > 0 || !current.last) && <div className="planner-toolbar planner-pagination">
          <span>Page {page + 1}</span><div className="planner-controls">
            <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
            <button type="button" disabled={current.last} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>}
      </Reveal>
    </section>
  );
}
