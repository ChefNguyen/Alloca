import { WorkspaceDate, WorkspaceSelect } from '@/components/layout/WorkspaceFields';
import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { Resource, Booking } from '@/types/api';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { availableEnds, businessDate, businessTime, dateAfter } from '@/lib/bookingTime';
import { createBooking, generateIdempotencyKey, getAvailability, searchBookingOwners, searchBookingResources } from '@/services/bookingApi';
import type { Availability, BookingOwner } from '@/services/bookingApi';
import { ReservationAttendees } from './ReservationAttendees';

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  resources?: Resource[];
  initialResourceId?: string;
  initialDate?: string;
  initialStartTime?: string;
  initialEndTime?: string;
  onBookingSuccess: (newBooking: Booking) => void;
}
export const BookingModal: React.FC<BookingModalProps> = props => {
  const { user } = useAuth();
  return props.isOpen ? <BookingForm key={`${user?.id}/${user?.role}/${user?.department?.id}`} {...props} /> : null;
};
const inputClass = 'w-full h-11 px-3 rounded-md bg-[var(--theme-page)] text-[color:var(--theme-ink)] text-sm border border-[var(--theme-border)] focus:outline-none focus:ring-1 focus:ring-[#D97757] disabled:opacity-50';
const message = (error: unknown) => error instanceof Error ? error.message : 'Could not reach the server.';

const BookingForm: React.FC<BookingModalProps> = ({
  onClose,
  resources,
  initialResourceId,
  initialDate,
  initialStartTime,
  initialEndTime,
  onBookingSuccess,
}) => {
  const { user } = useAuth();
  const canDelegate = user?.role === 'ADMIN' || (user?.role === 'MANAGER' && !!user.department);
  const [options, setOptions] = useState<Resource[]>(resources ?? []);
  const [resourceId, setResourceId] = useState(initialResourceId || resources?.find(r => r.status === 'AVAILABLE')?.id || '');
  const [resourcePage, setResourcePage] = useState(0);
  const [moreResources, setMoreResources] = useState(false);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const catalogKey = `${resourcePage}/${catalogRevision}`;
  const [catalogResult, setCatalogResult] = useState<{ key: string; error?: string } | null>(null);
  const resourcesLoading = !resources && catalogResult?.key !== catalogKey;
  const catalogError = catalogResult?.key === catalogKey ? catalogResult.error : null;
  const [date, setDate] = useState(() => initialDate || businessDate());
  const [start, setStart] = useState(() => initialStartTime ? new Date(initialStartTime).toISOString() : '');
  const [end, setEnd] = useState(() => initialEndTime ? new Date(initialEndTime).toISOString() : '');
  const [purpose, setPurpose] = useState('');
  const [attendees, setAttendees] = useState<string[]>([]);
  const [guestEmail, setGuestEmail] = useState('');
  const selected = (resources ?? options).find(resource => resource.id === resourceId);
  const guestLimit = selected?.type === 'ROOM' ? Math.min(50, selected.capacity - 1) : 0;
  const guestsReady = !guestEmail.trim() && attendees.length <= guestLimit;
  const [ownerId, setOwnerId] = useState('');
  const [ownerPage, setOwnerPage] = useState(0);
  const [owners, setOwners] = useState<BookingOwner[]>([]);
  const [moreOwners, setMoreOwners] = useState(false);
  const ownerKey = `${ownerPage}`;
  const [ownerResult, setOwnerResult] = useState<{ key: string; error?: string } | null>(null);
  const ownerError = ownerResult?.key === ownerKey ? ownerResult.error : null;
  const ownersLoading = canDelegate && ownerResult?.key !== ownerKey;
  const [refresh, setRefresh] = useState(0);
  const [availability, setAvailability] = useState<{ key: string; value?: Availability; error?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);
  const key = `${resourceId}/${date}/${refresh}`;

  useEffect(() => {
    if (resources) return;
    let active = true;
    const timer = setTimeout(() => {
      searchBookingResources('', resourcePage).then(result => {
        if (!active) return;
        setOptions(previous => resourcePage === 0 ? result.items : [...previous, ...result.items]);
        setMoreResources(!result.page.last);
        setCatalogResult({ key: catalogKey });
      }).catch(e => { if (active) setCatalogResult({ key: catalogKey, error: message(e) }); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [resources, resourcePage, catalogKey]);
  useEffect(() => {
    if (!canDelegate) return;
    let active = true;
    const timer = setTimeout(() => {
      searchBookingOwners('', ownerPage).then(result => {
        if (!active) return;
        setOwners(previous => ownerPage === 0 ? result.items : [...previous, ...result.items]);
        setMoreOwners(!result.page.last);
        setOwnerResult({ key: ownerKey });
      }).catch(e => { if (active) setOwnerResult({ key: ownerKey, error: message(e) }); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [canDelegate, ownerPage, ownerKey]);
  useEffect(() => {
    if (!resourceId || !date) return;
    let active = true;
    getAvailability(resourceId, date).then(value => {
      if (!active) return;
      // Spring may omit zero milliseconds. Normalize option values before comparing them.
      const availableSlots = value.availableSlots.map(slot => ({
        startTime: new Date(slot.startTime).toISOString(),
        endTime: new Date(slot.endTime).toISOString(),
      }));
      setAvailability({ key, value: { ...value, availableSlots } });
    }).catch(e => { if (active) setAvailability({ key, error: message(e) }); });
    return () => { active = false; };
  }, [key, resourceId, date]);

  const current = availability?.key === key ? availability : null;
  const slots = current?.value?.availableSlots ?? [];
  const ends = availableEnds(slots, start);
  const ready = guestsReady && current?.value?.resourceStatus === 'AVAILABLE' && slots.some(slot => slot.startTime === start) && ends.includes(end);
  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || !ready) return;
    submittingRef.current = true; setSubmitting(true); setError(null);
    const payload = {
      resourceId,
      ...(canDelegate && ownerId ? { userId: ownerId } : {}),
      startTime: start,
      endTime: end,
      ...(attendees.length ? { attendees: [...attendees].sort() } : {}),
      ...(purpose.trim() ? { purpose: purpose.trim() } : {}),
    };
    const signature = JSON.stringify(payload);
    if (idempotencyRef.current?.signature !== signature) {
      idempotencyRef.current = { signature, key: generateIdempotencyKey() };
    }
    const idempotencyKey = idempotencyRef.current.key;
    try {
      const booking = await createBooking(payload, idempotencyKey);
      idempotencyRef.current = null;
      onBookingSuccess(booking); onClose();
    } catch (e) {
      const retryable = !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
      if (retryable) {
        setError(message(e));
      } else {
        idempotencyRef.current = null;
        const guestError = e.fieldErrors.find(field => field.field.startsWith('attendees'));
        if (guestError) { setError(guestError.message); return; }
        setError(e instanceof ApiError && e.status === 409
          ? 'This time was just booked by someone else. Availability has been refreshed; choose another slot.' : message(e));
        setStart(''); setEnd(''); setRefresh(value => value + 1);
      }
    } finally { submittingRef.current = false; setSubmitting(false); }
  };

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
    <section role="dialog" aria-modal="true" aria-label="New reservation" className="reservation-dialog">
      <div className="reservation-banner">
        <div><h2>New reservation</h2><p className="reservation-note">Times shown in Vietnam time (UTC+7).</p></div>
        <div className="reservation-banner-actions">
          <button type="button" className="planner-button" aria-label="Close reservation" disabled={submitting} onClick={onClose}>
            <X size={16} aria-hidden="true" /> Close
          </button>
        </div>
      </div>
      <form onSubmit={handleSubmit} className="reservation-form">
        {error && <p role="alert" className="p-3 text-sm bg-[var(--theme-danger-wash)] text-[color:var(--theme-danger)] rounded">{error}</p>}
        <div className="reservation-form-row">
          <span>Requester</span>
          <div className="reservation-requester"><strong>{user?.fullName || user?.username || 'Signed-in user'}</strong>
            {user?.email && <span className="reservation-note">{user.email}</span>}</div>
        </div>
        <label className="reservation-form-row"><span className="reservation-row-label">Resource
          {resourcesLoading && <span role="status" className="reservation-note">Loading resources…</span>}</span>
          <WorkspaceSelect aria-label="Resource" className={inputClass} value={resourceId} disabled={submitting || resourcesLoading} required onChange={e => {
            setResourceId(e.target.value); setStart(''); setEnd(''); setError(null);
            setAttendees([]); setGuestEmail('');
          }}>
          <option value="">Select a resource</option>
          {options.map(resource => <option key={resource.id} value={resource.id} disabled={resource.status !== 'AVAILABLE'}>{resource.name} · {resource.type}{resource.status !== 'AVAILABLE' ? ` (${resource.status})` : ''}</option>)}
          </WorkspaceSelect></label>
        {catalogError && <p role="alert">{catalogError} <button type="button" onClick={() => setCatalogRevision(r => r + 1)}>Retry resources</button></p>}
        {!resources && moreResources && <button type="button" disabled={resourcesLoading} onClick={() => setResourcePage(p => p + 1)} className="text-xs underline">Load more resources</button>}
        {!resourcesLoading && !catalogError && options.length === 0 && <p role="status" className="text-xs">No available resources found.</p>}
        {canDelegate && <fieldset className="space-y-2" disabled={submitting}>
          <label className="reservation-form-row"><span className="reservation-row-label">Book for
            {ownersLoading && <span role="status" className="reservation-note">Loading people…</span>}</span>
            <WorkspaceSelect aria-label="Book for" className={inputClass} value={ownerId} disabled={ownersLoading} onChange={e => setOwnerId(e.target.value)}>
            <option value="">Myself</option>{owners.filter(owner => owner.id !== user?.id).map(owner => <option key={owner.id} value={owner.id}>{owner.username}</option>)}
          </WorkspaceSelect></label>
          {ownerError && <p role="alert">{ownerError} You can still book for yourself.</p>}
          {moreOwners && <button type="button" disabled={ownersLoading} onClick={() => setOwnerPage(p => p + 1)} className="text-xs underline">Load more people</button>}
        </fieldset>}
        <label className="reservation-form-row">Date<WorkspaceDate aria-label="Date" required className={inputClass} value={date} min={businessDate()} max={dateAfter(businessDate(), 30)} disabled={submitting} onChange={e => { setDate(e.target.value); setStart(''); setEnd(''); }} /></label>
        {current?.error && <div role="alert" className="text-sm text-[color:var(--theme-danger)]">{current.error} <button type="button" onClick={() => setRefresh(r => r + 1)} className="underline">Retry availability</button></div>}
        {current?.value && slots.length === 0 && <p role="status" className="text-sm">No bookable slots on this date. Try another date or resource.</p>}
        <label className="reservation-form-row"><span className="reservation-row-label">Start time
          {resourceId && !current && <span role="status" className="reservation-note">Loading availability…</span>}</span>
          <WorkspaceSelect aria-label="Start time" required className={inputClass} value={start} disabled={submitting || !slots.length} onChange={e => { setStart(e.target.value); setEnd(''); }}>
            <option value="">Select start</option>{slots.map(slot => <option key={slot.startTime} value={slot.startTime}>{businessTime(slot.startTime)}</option>)}
          </WorkspaceSelect></label>
        <label className="reservation-form-row">End time<WorkspaceSelect aria-label="End time" required className={inputClass} value={end} disabled={submitting || !ends.length} onChange={e => setEnd(e.target.value)}>
            <option value="">Select end</option>{ends.map(value => <option key={value} value={value}>{businessTime(value)}</option>)}
        </WorkspaceSelect></label>
        <label className="reservation-form-row">Reservation title<input className={inputClass} value={purpose} placeholder="Add a title (optional)" maxLength={500} disabled={submitting} onChange={e => setPurpose(e.target.value)} /></label>
        {guestLimit > 0 && <ReservationAttendees key={resourceId} disabled={submitting} limit={guestLimit}
          attendees={attendees} setAttendees={addresses => { setAttendees(addresses); setError(null); }}
          email={guestEmail} setEmail={setGuestEmail} invitationsEnabled={!!current?.value?.invitationsEnabled} />}
        <footer className="reservation-footer">
          <p className="reservation-note">Slots are not held until confirmation. Reservations last 30 minutes to 8 hours.</p>
          <button type="submit" disabled={!ready || submitting} className="workspace-primary">
            <Check size={16} aria-hidden="true" /> {submitting ? 'Confirming…' : 'Confirm reservation'}
          </button>
        </footer>
      </form>
    </section>
  </div>;
};
