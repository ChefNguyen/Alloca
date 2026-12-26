import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { MyBookings } from '../src/pages/MyBookings';
import { BookingModal } from '../src/components/booking/BookingModal';
import { ApiError } from '../src/lib/api';
import { screenCache } from '../src/lib/screenCache';
import { businessDate, dateAfter } from '../src/lib/bookingTime';
import * as api from '../src/services/bookingApi';
import { listZones } from '../src/services/resourceApi';

const state = vi.hoisted(() => ({ user: null as any, revision: 0, open: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('react-router-dom', async original => ({ ...await original<typeof import('react-router-dom')>(),
  useOutletContext: () => ({ bookingRevision: state.revision, onOpenBookingModal: state.open }),
}));
vi.mock('../src/services/bookingApi', () => ({ listBookings: vi.fn(), getBookingStatusCounts: vi.fn(), getBooking: vi.fn(), cancelBooking: vi.fn(),
  getAvailability: vi.fn(), createBooking: vi.fn(), searchBookingResources: vi.fn(), searchBookingOwners: vi.fn(),
  generateIdempotencyKey: vi.fn() }));
vi.mock('../src/services/resourceApi', () => ({ listZones: vi.fn() }));

const owner = { id: 'owner', username: 'owner', fullName: 'Owner', role: 'EMPLOYEE', department: null };
const resource = { id: 'room', name: 'Real room', type: 'ROOM', capacity: 8, status: 'AVAILABLE', zone: null, department: null, description: null, utilizationThreshold: 85, mapPosition: null } as any;
const tomorrow = dateAfter(businessDate(), 1);
const slot = (time: string) => new Date(`${tomorrow}T${time}:00+07:00`).toISOString();
const booking = { id: 'saved-booking', resource, user: owner, createdBy: owner, cancelledBy: null, cancelReason: null,
  purpose: 'Real reservation', status: 'CONFIRMED', startTime: slot('09:00'), endTime: slot('10:00'), createdAt: new Date().toISOString() } as any;
const page = (items = [booking], extra = {}) => ({ items, page: { number: 0, size: 10, totalElements: items.length, totalPages: 1, first: true, last: true, ...extra } });
const availability = { resourceId: 'room', date: tomorrow, timezone: 'Asia/Ho_Chi_Minh', resourceStatus: 'AVAILABLE', operatingWindows: [],
  availableSlots: [{ startTime: slot('09:00'), endTime: slot('09:30') }, { startTime: slot('09:30'), endTime: slot('10:00') }] };

beforeEach(() => {
  vi.resetAllMocks(); screenCache.clear(); state.user = owner; state.revision = 0;
  let seq = 0;
  vi.mocked(api.generateIdempotencyKey).mockImplementation(() => `idem-key-${++seq}`);
  vi.mocked(api.getBookingStatusCounts).mockResolvedValue({ CONFIRMED: 1, COMPLETED: 0, CANCELLED: 0 });
  vi.mocked(api.listBookings).mockResolvedValue(page() as any);
  vi.mocked(listZones).mockResolvedValue([]);
  vi.mocked(api.getAvailability).mockResolvedValue(availability);
  vi.mocked(api.getBooking).mockResolvedValue({ ...booking, statusHistory: [{ id: 'h1', oldStatus: null, newStatus: 'CONFIRMED', changedBy: owner, reason: 'Initial booking', changedAt: slot('08:00') }] });
  vi.mocked(api.searchBookingResources).mockResolvedValue(page([resource]) as any);
  vi.mocked(api.searchBookingOwners).mockResolvedValue(page([{ ...owner, id: 'delegate', username: 'colleague', isActive: true }]) as any);
  vi.mocked(api.createBooking).mockResolvedValue(booking);
  vi.mocked(api.cancelBooking).mockResolvedValue(undefined);
});
afterEach(cleanup);
const renderList = () => render(<MemoryRouter><MyBookings /></MemoryRouter>);
const renderForm = (extra: object = {}) => {
  const onSuccess = vi.fn(); const onClose = vi.fn();
  render(<BookingModal isOpen resources={[resource]} initialResourceId="room" onClose={onClose} onBookingSuccess={onSuccess} {...extra} />);
  fireEvent.change(screen.getByLabelText('Date', { selector: 'input' }), { target: { value: tomorrow } });
  return { onSuccess, onClose };
};
const chooseTime = async () => {
  await waitFor(() => expect(within(screen.getByLabelText('Start time', { selector: 'select' })).getByText('09:00', { selector: 'option' })).toBeTruthy());
  fireEvent.change(screen.getByLabelText('Start time', { selector: 'select' }), { target: { value: slot('09:00') } });
  fireEvent.change(screen.getByLabelText('End time', { selector: 'select' }), { target: { value: slot('10:00') } });
};

it('sends the saved guest list with the reservation', async () => {
  const user = userEvent.setup();
  renderForm();
  expect(screen.getByText('Requester')).toBeTruthy();
  expect(screen.getByText(owner.fullName)).toBeTruthy();
  const attendees = screen.getByRole('textbox', { name: 'Attendees' });
  const confirm = screen.getByRole('button', { name: 'Confirm reservation' });
  expect(confirm.closest('footer')).toBeTruthy();
  expect(attendees.compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const addGuest = screen.getByRole('button', { name: 'Add guest' });
  await user.type(attendees, 'invalid');
  await user.click(addGuest);
  expect(screen.getByRole('alert').textContent).toBe('Enter a valid email address.');
  await user.clear(attendees);
  await user.type(attendees, 'guest@example.test{Enter}');
  expect(within(screen.getByRole('list', { name: 'Guests' })).getByText('guest@example.test')).toBeTruthy();
  await user.type(attendees, 'GUEST@example.test');
  await user.click(addGuest);
  expect(screen.getByRole('alert').textContent).toBe('This attendee is already on the list.');
  await user.click(screen.getByRole('button', { name: 'Remove guest@example.test' }));
  expect(screen.queryByRole('list', { name: 'Guests' })).toBeNull();
  await user.clear(attendees);
  await user.type(attendees, 'person@example.test{Enter}');
  await chooseTime();
  await user.click(screen.getByRole('button', { name: 'Confirm reservation' }));
  expect(api.createBooking).toHaveBeenCalledExactlyOnceWith({
    resourceId: 'room', startTime: slot('09:00'), endTime: slot('10:00'), attendees: ['person@example.test'],
  }, 'idem-key-1');
});

it('counts the owner, blocks an unadded guest and clears guests when switching to a desk', async () => {
  renderForm({ resources: [{ ...resource, capacity: 2 }, { ...resource, id: 'desk', type: 'DESK' }] });
  await chooseTime();
  const email = screen.getByRole('textbox', { name: 'Attendees' }) as HTMLInputElement;
  const confirm = screen.getByRole('button', { name: 'Confirm reservation' }) as HTMLButtonElement;
  expect(screen.getByText(/saved without email/)).toBeTruthy();
  await userEvent.type(email, 'Guest@example.test');
  expect(confirm.disabled).toBe(true);
  await userEvent.type(email, '{Enter}');
  expect(confirm.disabled).toBe(false);
  expect(email.disabled).toBe(true);
  expect(screen.getByText(/Guest limit reached/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Resource', { selector: 'select' }), { target: { value: 'desk' } });
  expect(screen.queryByRole('textbox', { name: 'Attendees' })).toBeNull();
  await chooseTime();
  await userEvent.click(confirm);
  expect(vi.mocked(api.createBooking).mock.calls[0][0]).not.toHaveProperty('attendees');
});

it('renders saved guests in authorized details', async () => {
  vi.mocked(api.getBooking).mockResolvedValue({ ...booking, attendees: ['guest@example.test'], statusHistory: [] });
  renderList();
  await userEvent.click(await screen.findByRole('button', { name: 'Details & history' }));
  expect(await screen.findByText('guest@example.test')).toBeTruthy();
});

describe('My Bookings with real asynchronous API commands', () => {
  it('offers an uploaded room floor map only for confirmed reservations', async () => {
    const zone = { id: 'zone', name: 'Studio', building: 'Annex', floor: '2' };
    const room = { ...resource, zone };
    vi.mocked(listZones).mockResolvedValue([{ ...zone, floorMapUrl: '/studio.png' }]);
    vi.mocked(api.listBookings).mockResolvedValue(page([
      { ...booking, resource: room },
      { ...booking, id: 'cancelled-booking', resource: room, status: 'CANCELLED' },
    ]) as any);
    renderList();
    const showMap = await screen.findByRole('button', { name: '2D floor map' });
    expect(screen.getAllByRole('button', { name: '2D floor map' })).toHaveLength(1);
    const [, confirmedRow, cancelledRow] = screen.getAllByRole('row');
    expect(within(confirmedRow).getAllByRole('button').map(button => button.textContent)).toEqual([
      'Details & history', 'Resource', '2D floor map', 'Cancel reservation',
    ]);
    expect(within(cancelledRow).getAllByRole('button').map(button => button.textContent)).toEqual([
      'Details & history', 'Resource',
    ]);
    await userEvent.click(showMap);
    expect(screen.getByRole('img', { name: '2D floor map for Studio' }).getAttribute('src')).toBe('/studio.png');
  });

  it('loads authenticated own bookings and requests status/page filters from the server', async () => {
    vi.mocked(api.listBookings).mockResolvedValue(page([booking], { last: false, totalPages: 2, totalElements: 11 }) as any);
    renderList();
    expect(screen.getByRole('status').textContent).toContain('Loading');
    await screen.findByText('Real reservation');
    expect(api.listBookings).toHaveBeenCalledWith(expect.objectContaining({ userId: 'owner', page: 0 }));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(api.listBookings).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })));
    fireEvent.change(screen.getByLabelText('Status', { selector: 'select' }), { target: { value: 'CANCELLED' } });
    await waitFor(() => expect(api.listBookings).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0, status: 'CANCELLED' })));
  });

  it('supports Manager department scope and applies UTC+7 date boundaries', async () => {
    state.user = { ...owner, role: 'MANAGER', department: { id: 'A' } };
    renderList(); await screen.findByText('Real reservation');
    fireEvent.change(screen.getByLabelText('Scope', { selector: 'select' }), { target: { value: 'permitted' } });
    fireEvent.change(screen.getByLabelText('From date', { selector: 'input' }), { target: { value: '2030-06-10' } });
    fireEvent.change(screen.getByLabelText('To date', { selector: 'input' }), { target: { value: '2030-06-10' } });
    await waitFor(() => expect(api.listBookings).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2030-06-09T17:00:00.000Z', to: '2030-06-10T17:00:00.000Z' })));
    expect(vi.mocked(api.listBookings).mock.calls.at(-1)?.[0]).not.toHaveProperty('userId');
  });

  it('refreshes after creation and shows history fetched from the detail endpoint', async () => {
    const result = renderList(); await screen.findByText('Real reservation');
    await userEvent.click(screen.getByRole('button', { name: 'Details & history' }));
    await screen.findByText('Initial booking'); expect(api.getBooking).toHaveBeenCalledWith(booking.id);
    state.revision = 1; result.rerender(<MemoryRouter><MyBookings /></MemoryRouter>);
    await waitFor(() => expect(api.listBookings).toHaveBeenCalledTimes(2));
  });

  it('waits for successful cancellation, submits reason and refetches server state', async () => {
    vi.mocked(api.listBookings).mockResolvedValueOnce(page() as any).mockResolvedValue(page([{ ...booking, status: 'CANCELLED', cancelReason: 'Changed plans' }]) as any);
    renderList(); await screen.findByText('Real reservation');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel reservation' }));
    fireEvent.change(screen.getByLabelText('Cancellation reason'), { target: { value: 'Changed plans' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
    await screen.findByText('Cancellation reason: Changed plans');
    expect(api.cancelBooking).toHaveBeenCalledWith(booking.id, 'Changed plans', 'idem-key-1');
    expect(api.listBookings).toHaveBeenCalledTimes(2);
  });

  it('reuses Idempotency-Key when retrying cancellation after a network error and rotates on reason change', async () => {
    vi.mocked(api.cancelBooking)
      .mockRejectedValueOnce(new ApiError(0, { code: 'NETWORK_ERROR', message: 'Network down' }))
      .mockResolvedValueOnce(undefined);
    renderList(); await screen.findByText('Real reservation');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel reservation' }));
    fireEvent.change(screen.getByLabelText('Cancellation reason'), { target: { value: 'Flight delayed' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Network down');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
    await waitFor(() => expect(api.cancelBooking).toHaveBeenCalledTimes(2));
    expect(api.cancelBooking).toHaveBeenNthCalledWith(1, booking.id, 'Flight delayed', 'idem-key-1');
    expect(api.cancelBooking).toHaveBeenNthCalledWith(2, booking.id, 'Flight delayed', 'idem-key-1');
  });

  it('does not announce success on a 409 cancellation and shows the error for retry', async () => {
    vi.mocked(api.cancelBooking).mockRejectedValue(new ApiError(409, { message: 'Booking already started' }));
    renderList(); await screen.findByText('Real reservation');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel reservation' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Booking already started');
    expect(screen.queryByText(/was cancelled/)).toBeNull();
  });

  it('hides cancellation after start and renders explicit error/empty states', async () => {
    vi.mocked(api.listBookings).mockResolvedValueOnce(page([{ ...booking, startTime: '2000-01-01T02:00:00Z' }]) as any);
    renderList(); await screen.findByText('Real reservation');
    expect(screen.queryByRole('button', { name: 'Cancel reservation' })).toBeNull();
    vi.mocked(api.listBookings).mockRejectedValueOnce(new ApiError(500, { message: 'Unavailable' }));
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await screen.findByRole('alert');
    vi.mocked(api.listBookings).mockResolvedValueOnce(page([]) as any);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('No reservations found for these filters.');
  });
});

describe('Booking form API integration', () => {
  it('accepts the same instant with or without milliseconds in a preselected interval', async () => {
    vi.mocked(api.getAvailability).mockResolvedValue({ ...availability, availableSlots: availability.availableSlots.map(s => ({
      startTime: s.startTime.replace('.000Z', 'Z'), endTime: s.endTime.replace('.000Z', 'Z'),
    })) });
    renderForm({ initialDate: tomorrow, initialStartTime: slot('09:00'), initialEndTime: slot('10:00') });
    await screen.findByText('09:00', { selector: 'option' });
    expect((screen.getByLabelText('Start time', { selector: 'select' }) as HTMLSelectElement).value).toBe(slot('09:00'));
    expect((screen.getByRole('button', { name: 'Confirm reservation' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not accept a preselected interval when its last slot is taken', async () => {
    vi.mocked(api.getAvailability).mockResolvedValue({ ...availability, availableSlots: availability.availableSlots.slice(0, 1) });
    renderForm({ initialDate: tomorrow, initialStartTime: slot('09:00'), initialEndTime: slot('10:00') });
    await screen.findByText('09:00', { selector: 'option' });
    expect((screen.getByRole('button', { name: 'Confirm reservation' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows loading indicators without adding rows to the form', async () => {
    state.user = { ...owner, role: 'MANAGER', department: { id: 'A' } };
    renderForm({ resources: undefined, initialResourceId: undefined });
    for (const label of ['Loading resources…', 'Loading people…']) {
      const indicator = screen.getByText(label);
      expect(indicator.getAttribute('role')).toBe('status');
      expect(indicator.closest('.reservation-row-label')).toBeTruthy();
    }
    await screen.findByText(/Real room/, { selector: 'option' });
    await screen.findByText('colleague', { selector: 'option' });
    expect(screen.queryByText('Loading resources…')).toBeNull();
    expect(screen.queryByText('Loading people…')).toBeNull();
  });

  it('displays UTC availability as Vietnam time while submitting UTC values', async () => {
    const { onSuccess } = renderForm();
    await chooseTime();
    expect(slot('09:00')).toContain('T02:00:00.000Z');
    expect((screen.getByLabelText('Start time', { selector: 'select' }) as HTMLSelectElement).selectedOptions[0].textContent).toBe('09:00');
    expect((screen.getByLabelText('End time', { selector: 'select' }) as HTMLSelectElement).selectedOptions[0].textContent).toBe('10:00');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(api.createBooking).toHaveBeenCalledWith(expect.objectContaining({ startTime: slot('09:00'), endTime: slot('10:00') }), 'idem-key-1');
  });

  it('creates a persisted reservation with UTC timestamps and no fabricated owner/creator', async () => {
    const { onSuccess } = renderForm(); await chooseTime();
    fireEvent.change(screen.getByLabelText('Reservation title'), { target: { value: 'Planning' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(booking));
    expect(api.createBooking).toHaveBeenCalledWith({ resourceId: 'room', startTime: slot('09:00'), endTime: slot('10:00'), purpose: 'Planning' }, 'idem-key-1');
    expect(screen.queryByLabelText('Book for')).toBeNull();
  });

  it('keeps form selection and reuses Idempotency-Key on network/5xx retry, then rotates key when input changes', async () => {
    vi.mocked(api.createBooking)
      .mockRejectedValueOnce(new ApiError(0, { code: 'NETWORK_ERROR', message: 'Connection lost' }))
      .mockRejectedValueOnce(new ApiError(503, { message: 'Temporary outage' }))
      .mockResolvedValueOnce(booking);
    const { onSuccess } = renderForm(); await chooseTime();
    fireEvent.change(screen.getByLabelText('Reservation title'), { target: { value: 'Planning' } });
    const availabilityCalls = vi.mocked(api.getAvailability).mock.calls.length;

    await userEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Connection lost');
    // Slot selection and availability stay intact so the user can retry directly.
    expect((screen.getByLabelText('Start time', { selector: 'select' }) as HTMLSelectElement).value).toBe(slot('09:00'));
    expect((screen.getByLabelText('End time', { selector: 'select' }) as HTMLSelectElement).value).toBe(slot('10:00'));
    expect(api.getAvailability).toHaveBeenCalledTimes(availabilityCalls);

    await userEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Temporary outage');
    expect(api.createBooking).toHaveBeenNthCalledWith(1, expect.objectContaining({ purpose: 'Planning' }), 'idem-key-1');
    expect(api.createBooking).toHaveBeenNthCalledWith(2, expect.objectContaining({ purpose: 'Planning' }), 'idem-key-1');

    // Changing any field rotates to a fresh Idempotency-Key.
    fireEvent.change(screen.getByLabelText('Reservation title'), { target: { value: 'Updated planning' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(booking));
    expect(api.createBooking).toHaveBeenNthCalledWith(3, expect.objectContaining({ purpose: 'Updated planning' }), 'idem-key-2');
  });

  it('refreshes after conflict and never calls the success callback', async () => {
    vi.mocked(api.createBooking).mockRejectedValue(new ApiError(409, { code: 'BOOKING_TIME_CONFLICT' }));
    const { onSuccess } = renderForm(); await chooseTime();
    const calls = vi.mocked(api.getAvailability).mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
    expect((await screen.findByRole('alert')).textContent).toContain('just booked');
    await waitFor(() => expect(api.getAvailability).toHaveBeenCalledTimes(calls + 1));
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('supports authorized delegated booking from real user search', async () => {
    state.user = { ...owner, role: 'MANAGER', department: { id: 'A' } };
    renderForm(); await chooseTime();
    const colleague = await screen.findByText('colleague', { selector: 'option' });
    expect(colleague).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Book for', { selector: 'select' }), { target: { value: 'delegate' } });
    await userEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
    await waitFor(() => expect(api.createBooking).toHaveBeenCalledWith(expect.objectContaining({ userId: 'delegate' }), 'idem-key-1'));
  });

  it('shows availability loading without adding a row to the form', async () => {
    let resolveAvailability!: (value: any) => void;
    vi.mocked(api.getAvailability).mockImplementation(() => new Promise(resolve => { resolveAvailability = resolve; }));
    renderForm();
    const indicator = screen.getByText('Loading availability…');
    expect(indicator.getAttribute('role')).toBe('status');
    expect(indicator.closest('.reservation-row-label')).toBeTruthy();
    resolveAvailability(availability);
    await waitFor(() => expect(screen.queryByText('Loading availability…')).toBeNull());
    expect(within(screen.getByLabelText('Start time', { selector: 'select' })).getByText('09:00', { selector: 'option' })).toBeTruthy();
  });

  it('does not let an old availability response replace a newer date selection', async () => {
    let resolveOld!: (value: any) => void;
    vi.mocked(api.getAvailability).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    renderForm(); await chooseTime();
    resolveOld({ ...availability, availableSlots: [] });
    await waitFor(() => expect(within(screen.getByLabelText('Start time', { selector: 'select' })).getByText('09:00', { selector: 'option' })).toBeTruthy());
    expect(screen.queryByText(/No bookable slots/)).toBeNull();
  });

  it('loads global picker resources from the server and handles unavailable days', async () => {
    vi.mocked(api.getAvailability).mockResolvedValue({ ...availability, availableSlots: [] });
    renderForm({ resources: undefined, initialResourceId: undefined });
    await screen.findByText(/Real room/, { selector: 'option' });
    fireEvent.change(screen.getByLabelText('Resource', { selector: 'select' }), { target: { value: 'room' } });
    await screen.findByText(/No bookable slots/);
    expect((screen.getByRole('button', { name: 'Confirm reservation' }) as HTMLButtonElement).disabled).toBe(true);
    expect(api.createBooking).not.toHaveBeenCalled();
  });

  it('uses the Resource and Book for pickers without separate search fields', async () => {
    state.user = { ...owner, role: 'ADMIN' };
    renderForm({ resources: undefined, initialResourceId: undefined });
    await screen.findByText(/Real room/, { selector: 'option' });
    await screen.findByText('colleague', { selector: 'option' });
    expect(screen.queryByLabelText('Find resource')).toBeNull();
    expect(screen.queryByLabelText('Find a person')).toBeNull();
    expect(api.searchBookingResources).toHaveBeenCalledWith('', 0);
    expect((screen.getByLabelText('Book for', { selector: 'select' }) as HTMLSelectElement).disabled).toBe(false);
    expect(api.searchBookingOwners).toHaveBeenCalledWith('', 0);
  });
});

it('keeps all status totals across pages and status filters and scopes them to the owner', async () => {
  const counts = { CONFIRMED: 11, COMPLETED: 3, CANCELLED: 1 };
  vi.mocked(api.getBookingStatusCounts).mockResolvedValue(counts);
  vi.mocked(api.listBookings).mockResolvedValueOnce(page(
    Array.from({ length: 10 }, (_, id) => ({ ...booking, id: String(id) })),
    { totalElements: 15, totalPages: 2, last: false },
  )).mockResolvedValue(page([booking], { totalElements: 11, totalPages: 2 }));
  renderList();
  await screen.findAllByText('Real reservation');
  const pills = within(screen.getByRole('group', { name: 'Filter by reservation status' }));
  expect(pills.getByRole('button', { name: 'All 15' })).toBeTruthy();
  await userEvent.click(screen.getByRole('button', { name: 'Next' }));
  await userEvent.click(pills.getByRole('button', { name: 'Confirmed 11' }));
  expect(pills.getByRole('button', { name: 'Completed 3' })).toBeTruthy();
  expect(pills.getByRole('button', { name: 'Cancelled 1' })).toBeTruthy();
  expect(api.getBookingStatusCounts).toHaveBeenCalledExactlyOnceWith({ userId: owner.id });
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(api.getBookingStatusCounts).toHaveBeenCalledTimes(2);
});

it('can retry the overview independently of a successful list', async () => {
  vi.mocked(api.getBookingStatusCounts).mockRejectedValueOnce(new Error('offline'));
  renderList();
  await screen.findByText('Real reservation');
  await userEvent.click(screen.getByRole('button', { name: 'Retry overview' }));
  expect(await screen.findByRole('button', { name: 'All 1' })).toBeTruthy();
  expect(api.listBookings).toHaveBeenCalledTimes(1);
});

it.each(['Cancel reservation', 'Details & history'])('traps focus in %s and restores the opener on Escape', async name => {
  vi.mocked(api.getBooking).mockResolvedValue({ ...booking, statusHistory: [] });
  const user = userEvent.setup();
  renderList();
  const opener = await screen.findByRole('button', { name });
  await user.click(opener);
  const dialog = screen.getByRole('dialog');
  expect(dialog.contains(document.activeElement)).toBe(true);
  await user.tab({ shift: true });
  expect(dialog.contains(document.activeElement)).toBe(true);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(opener));
});

it('keeps the cancellation dialog open while the server processes the request', async () => {
  const pending = Promise.withResolvers<void>();
  vi.mocked(api.cancelBooking).mockReturnValueOnce(pending.promise);
  const user = userEvent.setup();
  renderList();
  await user.click(await screen.findByRole('button', { name: 'Cancel reservation' }));
  await user.click(screen.getByRole('button', { name: 'Confirm cancellation' }));
  await user.keyboard('{Escape}');
  expect(screen.getByRole('dialog')).toBeTruthy();
  pending.resolve();
  await screen.findByText(/was cancelled/);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('uses the same date and scope on the overview and table', async () => {
  state.user = { ...owner, role: 'MANAGER', department: { id: 'A' } };
  renderList();
  await screen.findByText('Real reservation');
  fireEvent.change(screen.getByLabelText('Scope', { selector: 'select' }), { target: { value: 'permitted' } });
  fireEvent.change(screen.getByLabelText('From date', { selector: 'input' }), { target: { value: '2030-06-10' } });
  fireEvent.change(screen.getByLabelText('To date', { selector: 'input' }), { target: { value: '2030-06-10' } });
  const dates = { from: '2030-06-09T17:00:00.000Z', to: '2030-06-10T17:00:00.000Z' };
  await waitFor(() => expect(api.getBookingStatusCounts).toHaveBeenLastCalledWith(dates));
  expect(api.listBookings).toHaveBeenLastCalledWith(expect.objectContaining(dates));
});
