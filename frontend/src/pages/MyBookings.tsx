import * as Dialog from '@radix-ui/react-dialog';
import { WorkspaceDate, WorkspaceSelect } from '@/components/layout/WorkspaceFields';
import { Reveal } from '@/components/layout/WorkspaceMotion';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext, useNavigate } from 'react-router-dom';
import { Armchair, Building2, ChevronLeft, ChevronRight, Monitor, Plus, RefreshCw, X } from 'lucide-react';
import { ReservationMapAction } from '@/components/booking/ReservationFloorMap';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { analyticsCache } from '@/lib/analyticsCache';
import { resourceCache } from '@/lib/resourceCache';
import { screenCache } from '@/lib/screenCache';
import { businessTime, dateAfter, formatBookingDate } from '@/lib/bookingTime';
import { cancelBooking, generateIdempotencyKey, getBooking, getBookingStatusCounts, listBookings } from '@/services/bookingApi';
import type { BookingDetails, BookingPage, BookingRecord } from '@/services/bookingApi';
import { listZones } from '@/services/resourceApi';
import type { BookingStatus, ResourceType, Zone } from '@/types/api';

const describeError = (error: unknown) => error instanceof ApiError
  ? [error.message, ...error.fieldErrors.map(field => `${field.field}: ${field.message}`)].join(' ')
  : 'Could not load reservations. Please try again.';
const buttonClass = 'planner-button';
const inputClass = 'p-2 rounded-md border border-[var(--theme-border)] bg-[var(--theme-card)] text-sm';
const statusClass = (status: BookingStatus) => status === 'CONFIRMED' ? 'bg-[var(--theme-success-wash)] text-[color:var(--theme-success)]'
  : status === 'CANCELLED' ? 'bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)]' : 'bg-[var(--theme-page)] text-[color:var(--theme-ink)]';

const resourceIcon = (type: ResourceType) => {
  if (type === 'EQUIPMENT') return <Monitor size={17} aria-hidden="true" />;
  if (type === 'DESK') return <Armchair size={17} aria-hidden="true" />;
  return <Building2 size={17} aria-hidden="true" />;
};

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? '').join('') || '?';

export const MyBookings: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { onOpenBookingModal, bookingRevision = 0, refreshRevision = 0 } = useOutletContext<{ onOpenBookingModal: () => void; bookingRevision?: number; refreshRevision?: number }>();
  const [scope, setScope] = useState('mine');
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('startTime,desc');
  const [pagination, setPagination] = useState({ revision: bookingRevision, page: 0 });
  const page = pagination.revision === bookingRevision ? pagination.page : 0;
  const setPage = useCallback((next: number | ((previous: number) => number)) => setPagination(previous => ({
    revision: bookingRevision, page: typeof next === 'function' ? next(previous.revision === bookingRevision ? previous.page : 0) : next,
  })), [bookingRevision]);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: BookingPage; error?: string } | null>(null);
  const [cancelling, setCancelling] = useState<BookingRecord | null>(null);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [zones, setZones] = useState<Zone[]>();
  const canSeeScope = user?.role === 'ADMIN' || (user?.role === 'MANAGER' && !!user.department);
  const effectiveScope = canSeeScope ? scope : 'mine';
  const rangeError = from && to && from > to ? 'The end date must not precede the start date.' : null;
  const userId = user?.id;
  const opener = useRef<HTMLButtonElement | null>(null);
  const refreshButton = useRef<HTMLButtonElement | null>(null);
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    (opener.current?.isConnected ? opener.current : refreshButton.current)?.focus();
  };
  const filters = useMemo(() => ({
    ...(effectiveScope === 'mine' ? { userId } : {}),
    ...(from ? { from: new Date(`${from}T00:00:00+07:00`).toISOString() } : {}),
    ...(to ? { to: new Date(`${dateAfter(to, 1)}T00:00:00+07:00`).toISOString() } : {}),
  }), [userId, effectiveScope, from, to]);
  const [overviewRetry, setOverviewRetry] = useState(0);
  const overviewCacheKey = `bookings:counts:${JSON.stringify([userId, user?.role, user?.department?.id, filters])}`;
  const overviewKey = JSON.stringify([userId, user?.role, user?.department?.id, filters, reload, bookingRevision, refreshRevision, overviewRetry]);
  const [overview, setOverview] = useState<{ key: string; counts?: Record<BookingStatus, number> }>();
  const allowCache = reload === 0 && bookingRevision === 0 && refreshRevision === 0;
  const cachedCounts = allowCache && overviewRetry === 0
    ? screenCache.get<Record<BookingStatus, number>>(overviewCacheKey)
    : undefined;
  const counts = overview?.key === overviewKey ? overview.counts : cachedCounts;
  const total = counts && counts.CONFIRMED + counts.COMPLETED + counts.CANCELLED;
  useEffect(() => {
    if (!userId || rangeError) return;
    let active = true;
    getBookingStatusCounts(filters)
      .then(counts => {
        if (!active) return;
        screenCache.set(overviewCacheKey, counts);
        setOverview({ key: overviewKey, counts });
      })
      .catch(() => { if (active) setOverview({ key: overviewKey }); });
    return () => { active = false; };
  }, [filters, userId, rangeError, overviewKey, overviewCacheKey]);

  const listCacheKey = `bookings:list:${JSON.stringify([userId, user?.role, user?.department?.id, effectiveScope, status, from, to, sort, page])}`;
  const key = JSON.stringify([userId, user?.role, user?.department?.id, effectiveScope, status, from, to, sort, page, reload, bookingRevision, refreshRevision]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!userId || rangeError) return;
    let active = true;
    listBookings({ ...filters, page, size: 10, sort, ...(status ? { status } : {}) }).then(data => {
      if (!active) return;
      if (!data.items.length && page > 0) { setPage(p => p - 1); return; }
      screenCache.set(listCacheKey, data);
      setResult({ key, data });
    }).catch(error => { if (active) setResult({ key, error: describeError(error) }); });
    return () => { active = false; };
  }, [key, listCacheKey, userId, rangeError, page, sort, status, filters, setPage]);

  const cachedList = allowCache ? screenCache.get<BookingPage>(listCacheKey) : undefined;
  const current = result?.key === key ? result : cachedList ? { key, data: cachedList } : null;
  const records = current?.data?.items ?? [];
  const metadata = current?.data?.page;
  const hasMappedReservations = records.some(booking => booking.status === 'CONFIRMED'
    && booking.resource.type === 'ROOM' && booking.resource.zone);

  useEffect(() => {
    if (!hasMappedReservations || zones) return;
    let active = true;
    listZones().then(items => { if (active) setZones(items); }).catch(() => {});
    return () => { active = false; };
  }, [hasMappedReservations, zones]);
  const cancelIdempotencyRef = useRef<{ signature: string; key: string } | null>(null);
  const handleCancelBooking = async () => {
    if (!cancelling || busyRef.current) return;
    busyRef.current = true; setBusy(true); setCancelError(null);
    const trimmedReason = reason.trim() || undefined;
    const signature = JSON.stringify({ id: cancelling.id, reason: trimmedReason ?? null });
    if (cancelIdempotencyRef.current?.signature !== signature) {
      cancelIdempotencyRef.current = { signature, key: generateIdempotencyKey() };
    }
    const idempotencyKey = cancelIdempotencyRef.current.key;
    try {
      await cancelBooking(cancelling.id, trimmedReason, idempotencyKey);
      cancelIdempotencyRef.current = null;
      analyticsCache.invalidate();
      screenCache.clear();
      setFeedback(`Reservation for ${cancelling.resource.name} was cancelled.`);
      setCancelling(null); setReload(r => r + 1);
    } catch (error) {
      setCancelError(describeError(error));
      const retryable = !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
      if (!retryable) {
        cancelIdempotencyRef.current = null;
        setReload(r => r + 1); // A 409 may mean another actor changed this booking.
      }
    } finally { busyRef.current = false; setBusy(false); }
  };
  const refreshPage = () => { resourceCache.invalidate(); screenCache.clear(); setReload(r => r + 1); setNow(Date.now()); };

  const statusSegments: { key: BookingStatus; label: string; count?: number }[] = [
    { key: 'CONFIRMED', label: 'Confirmed', count: counts?.CONFIRMED },
    { key: 'COMPLETED', label: 'Completed', count: counts?.COMPLETED },
    { key: 'CANCELLED', label: 'Cancelled', count: counts?.CANCELLED },
  ];
  const toggleStatusFilter = (next: BookingStatus | '') => {
    setStatus(currentStatus => currentStatus === next ? '' : next);
    setPage(0);
  };

  return <section className="planner-page workspace-page-stack text-[color:var(--theme-ink)]">
    <Reveal index={0} className="planner-surface bookings-overview">
      <div className="bookings-overview-head">
        <div>
          <h2>Reservation overview</h2>
          <p>Tap a status to filter the table</p>
        </div>
        <div className="bookings-overview-actions">
          <span className="bookings-overview-total">{total ?? '—'} reservations</span>
          <button ref={refreshButton} type="button" className={buttonClass} onClick={refreshPage}><RefreshCw size={14} aria-hidden="true" /> Refresh</button>
          <button type="button" className="workspace-primary" onClick={onOpenBookingModal}><Plus size={15} aria-hidden="true" /> New reservation</button>
        </div>
      </div>
      <div className="bookings-meter" aria-hidden="true">
        {statusSegments.filter(seg => (seg.count ?? 0) > 0).map(seg => (
          <span key={seg.key} className="bookings-meter-segment" data-status={seg.key} style={{ flexGrow: seg.count }} />
        ))}
      </div>
      <div className="bookings-status-pills" role="group" aria-label="Filter by reservation status">
        <button type="button" className="bookings-status-pill" aria-label={`All ${total ?? '—'}`} aria-pressed={status === ''} onClick={() => { setStatus(''); setPage(0); }}>
          <span className="bookings-status-dot" data-status="ALL" aria-hidden="true" />
          <span>All</span>
          <strong>{total ?? '—'}</strong>
        </button>
        {statusSegments.map(seg => (
          <button key={seg.key} type="button" className="bookings-status-pill" aria-label={`${seg.label} ${seg.count ?? '—'}`} aria-pressed={status === seg.key} onClick={() => toggleStatusFilter(seg.key)}>
            <span className="bookings-status-dot" data-status={seg.key} aria-hidden="true" />
            <span>{seg.label}</span>
            <strong>{seg.count ?? '—'}</strong>
          </button>
        ))}
      </div>
      {overview?.key === overviewKey && !counts && <p role="alert" className="text-sm text-[color:var(--theme-danger)]">
        Could not load reservation totals. <button type="button" className="underline" onClick={() => setOverviewRetry(n => n + 1)}>Retry overview</button>
      </p>}
    </Reveal>

    {feedback && <p role="status" className="p-3 bg-[var(--theme-success-wash)] text-[color:var(--theme-success)] rounded-xl border border-[var(--theme-success-wash)] text-sm">{feedback}</p>}
    {rangeError && <p role="alert" className="p-3 bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)] rounded-xl border border-[var(--theme-danger-wash)] text-sm">{rangeError}</p>}

    <Reveal index={1} className="planner-surface bookings-table-card">
      <div className="bookings-card-head">
        <div className="bookings-card-title">
          <h2>All reservations</h2>
          <p>{records.length} shown</p>
        </div>
        <div className="bookings-filters">
          {canSeeScope && <label>Scope<WorkspaceSelect aria-label="Scope" value={scope} onChange={e => { setScope(e.target.value); setPage(0); }}>
            <option value="mine">My bookings</option><option value="permitted">{user?.role === 'ADMIN' ? 'All bookings' : 'My department'}</option>
          </WorkspaceSelect></label>}
          <label>Status<WorkspaceSelect aria-label="Status" value={status} onChange={e => { setStatus(e.target.value as BookingStatus | ''); setPage(0); }}>
            <option value="">All statuses</option><option value="CONFIRMED">Confirmed</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option>
          </WorkspaceSelect></label>
          <label>From date<WorkspaceDate aria-label="From date" value={from} onChange={e => { setFrom(e.target.value); setPage(0); }} /></label>
          <label>To date<WorkspaceDate aria-label="To date" value={to} onChange={e => { setTo(e.target.value); setPage(0); }} /></label>
          <label>Sort<WorkspaceSelect aria-label="Sort" value={sort} onChange={e => { setSort(e.target.value); setPage(0); }}>
            <option value="startTime,desc">Latest start first</option><option value="startTime,asc">Earliest start first</option><option value="createdAt,desc">Recently created</option>
          </WorkspaceSelect></label>
        </div>
      </div>

      {!rangeError && !current && <p role="status" className="planner-message">Loading reservations…</p>}
      {current?.error && <div role="alert" className="m-4 p-4 rounded-xl bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)] text-sm">{current.error} <button type="button" className="underline font-semibold" onClick={refreshPage}>Retry</button></div>}

      {!rangeError && current?.data && <section aria-label="Reservations">
        {!records.length ? <p className="py-12 text-center text-sm text-[color:var(--theme-muted)]">No reservations found for these filters.</p> : <div className="bookings-table-scroll">
          <table className="bookings-table">
            <thead>
              <tr>
                <th scope="col">Reservation</th>
                <th scope="col">Date &amp; time</th>
                <th scope="col">Status</th>
                <th scope="col">Owner</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {records.map(booking => <tr key={booking.id}>
                <td>
                  <div className="bookings-cell-main">
                    <span className="bookings-icon-tile">{resourceIcon(booking.resource.type)}</span>
                    <div>
                      <div className="bookings-title">{booking.purpose || 'Resource reservation'}</div>
                      <div className="bookings-subtitle">
                        {booking.resource.name}
                        {booking.resource.zone ? ` · ${booking.resource.zone.name}` : ''}
                      </div>
                      {booking.cancelReason && <div className="bookings-cancel-note">Cancellation reason: {booking.cancelReason}</div>}
                    </div>
                  </div>
                </td>
                <td className="bookings-time">
                  <div className="font-medium">{formatBookingDate(booking.startTime)}</div>
                  <div className="bookings-subtitle">{businessTime(booking.startTime)}–{businessTime(booking.endTime)}</div>
                </td>
                <td>
                  <span className={`inline-flex items-center text-[11px] font-semibold rounded-full px-2.5 py-1 ${statusClass(booking.status)}`}>{booking.status}</span>
                </td>
                <td>
                  <div className="bookings-owner">
                    <span className="bookings-avatar" aria-hidden="true">{initials(booking.user.fullName)}</span>
                    <div>
                      <div className="font-medium">{booking.user.fullName}</div>
                      <div className="bookings-subtitle">Created by: {booking.createdBy.fullName}</div>
                    </div>
                  </div>
                </td>
                <td>
                  <div className="bookings-row-actions">
                    <button type="button" className={`${buttonClass} bookings-action-details`} onClick={e => { opener.current = e.currentTarget; setDetailsId(booking.id); }}>Details &amp; history</button>
                    {booking.resource.status !== 'DELETED' && <button type="button" className={`${buttonClass} bookings-action-resource`} onClick={() => navigate(`/resources/${booking.resource.id}`)}>Resource</button>}
                    {booking.status === 'CONFIRMED' && booking.resource.type === 'ROOM' && booking.resource.zone && <div className="bookings-action-map">
                      <ReservationMapAction resource={booking.resource} zone={zones?.find(zone => zone.id === booking.resource.zone?.id)} />
                    </div>}
                    {booking.status === 'CONFIRMED' && Date.parse(booking.startTime) > now && <button type="button" className={`${buttonClass} bookings-action-cancel`} onClick={e => {
                      opener.current = e.currentTarget;
                      cancelIdempotencyRef.current = null; setCancelling(booking); setReason(''); setCancelError(null); setFeedback(null);
                    }}>Cancel reservation</button>}
                  </div>
                </td>
              </tr>)}
            </tbody>
          </table>
        </div>}
        <div className="bookings-pagination">
          <span>{metadata?.totalElements ?? 0} reservations · Page {(metadata?.number ?? 0) + 1} of {Math.max(metadata?.totalPages ?? 0, 1)}</span>
          <div className="planner-controls">
            <button type="button" disabled={metadata?.first ?? true} onClick={() => setPage(p => p - 1)}><ChevronLeft size={15} aria-hidden="true" /> Previous</button>
            <button type="button" disabled={metadata?.last ?? true} onClick={() => setPage(p => p + 1)}>Next <ChevronRight size={15} aria-hidden="true" /></button>
          </div>
        </div>
      </section>}
    </Reveal>

    {cancelling && <Dialog.Root open onOpenChange={open => {
      if (!open && !busyRef.current) { cancelIdempotencyRef.current = null; setCancelling(null); }
    }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content aria-describedby={undefined} aria-label="Cancel reservation" onCloseAutoFocus={restoreFocus}
          onInteractOutside={e => e.preventDefault()}
          className="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-md max-h-[90vh] overflow-y-auto p-6 bg-[var(--theme-panel)] text-[color:var(--theme-ink)] border border-[var(--theme-border)] rounded-[20px] shadow-xl space-y-4">
          <Dialog.Title className="text-xl font-semibold">Cancel reservation?</Dialog.Title><p className="text-sm text-[color:var(--theme-muted)]">{cancelling.resource.name} · {formatBookingDate(cancelling.startTime)} · {businessTime(cancelling.startTime)}</p>
          <p className="text-xs text-[color:var(--theme-muted)]">Cancellation is allowed only before the booking starts.</p>
          {cancelError && <p role="alert" className="text-sm text-[color:var(--theme-danger)]">{cancelError}</p>}
          <label className="text-xs block font-medium text-[color:var(--theme-muted)]">Reason (optional)<textarea aria-label="Cancellation reason" className={`${inputClass} w-full block mt-1`} maxLength={500} value={reason} disabled={busy} onChange={e => setReason(e.target.value)} /></label>
          <div className="flex justify-end gap-2"><button type="button" disabled={busy} className="px-3 py-2 rounded-[12px] text-sm border border-[var(--theme-border)] hover:bg-[var(--theme-accent-wash)] disabled:opacity-50" onClick={() => { cancelIdempotencyRef.current = null; setCancelling(null); }}>Keep reservation</button>
            <button type="button" disabled={busy} className="px-4 py-2 rounded-[12px] text-sm font-semibold bg-[var(--theme-solid)] text-[color:var(--theme-solid-text)] disabled:opacity-50" onClick={handleCancelBooking}>{busy ? 'Cancelling…' : 'Confirm cancellation'}</button></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>}
    {detailsId && <BookingHistoryDialog restoreFocus={restoreFocus} key={`${detailsId}/${reload}/${user?.id}/${user?.role}/${user?.department?.id}`} id={detailsId} onClose={() => setDetailsId(null)} />}
  </section>;
};

const BookingHistoryDialog = ({ id, onClose, restoreFocus }: { id: string; onClose: () => void; restoreFocus: (event: Event) => void }) => {
  const [response, setResult] = useState<{ key: string; data?: BookingDetails; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = `${id}/${retry}`;
  const result = response?.key === key ? response : null;
  useEffect(() => {
    let active = true;
    getBooking(id).then(data => { if (active) setResult({ key, data }); })
      .catch(error => { if (active) setResult({ key, error: describeError(error) }); });
    return () => { active = false; };
  }, [id, retry, key]);
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <Dialog.Content aria-describedby={undefined} aria-label="Booking details and history" onCloseAutoFocus={restoreFocus}
        className="fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-lg max-h-[90vh] overflow-y-auto p-6 bg-[var(--theme-panel)] text-[color:var(--theme-ink)] border border-[var(--theme-border)] rounded-[20px] shadow-xl space-y-4">
        <div className="flex justify-between items-center"><Dialog.Title className="text-xl font-semibold">Details &amp; history</Dialog.Title><button type="button" className="inline-flex items-center justify-center w-8 h-8 rounded-full hover:bg-[var(--theme-accent-wash)]" aria-label="Close history" onClick={onClose}><X size={16} strokeWidth={1.85} aria-hidden="true" /></button></div>
        {!result && <p role="status">Loading booking history…</p>}
        {result?.error && <div role="alert">{result.error} <button type="button" className="underline" onClick={() => setRetry(r => r + 1)}>Retry history</button></div>}
        {result?.data && <><p className="font-medium">{result.data.resource.name} · {result.data.status}</p>
          <p className="text-xs text-[color:var(--theme-muted)]">Owner: {result.data.user.fullName} · Created by: {result.data.createdBy.fullName}</p>
          {result.data.cancelledBy && <p className="text-xs text-[color:var(--theme-muted)]">Cancelled by: {result.data.cancelledBy.fullName}</p>}
          {!!result.data.attendees?.length && <div className="text-sm">
            <p className="font-medium">Guests ({result.data.attendees.length})</p>
            <ul className="break-all text-[color:var(--theme-muted)]">{result.data.attendees.map(email => <li key={email}>{email}</li>)}</ul>
          </div>}
          <ol className="space-y-4">{result.data.statusHistory.map(entry => <li key={entry.id} className="border-l-2 border-[#D97757] pl-3 text-sm">
            <p className="font-medium">{entry.oldStatus ? `${entry.oldStatus} → ` : ''}{entry.newStatus}</p><p className="text-xs text-[color:var(--theme-muted)]">{formatBookingDate(entry.changedAt)} {businessTime(entry.changedAt)} · {entry.changedBy?.fullName ?? 'System'}</p>
            {entry.reason && <p className="text-xs mt-1">{entry.reason}</p>}
          </li>)}</ol>
          {!result.data.statusHistory.length && <p className="text-sm text-[color:var(--theme-muted)]">No history recorded.</p>}
        </>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
};
