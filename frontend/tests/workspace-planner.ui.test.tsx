import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { Schedule } from '../src/pages/Schedule';
import { MyCalendar } from '../src/pages/MyCalendar';
import { AppLayout } from '../src/components/layout/AppLayout';
import { screenCache } from '../src/lib/screenCache';
import { createBooking, getAvailability, listBookings, type Availability, type BookingRecord } from '../src/services/bookingApi';
import { listDepartments, listResources, listZones } from '../src/services/resourceApi';
import type { Resource } from '../src/types/api';

vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('../src/components/layout/NotificationBell', () => ({ NotificationBell: () => null }));
vi.mock('../src/services/resourceApi', () => ({ listDepartments: vi.fn(), listResources: vi.fn(), listZones: vi.fn(async () => []) }));
vi.mock('../src/services/bookingApi', () => ({
  createBooking: vi.fn(), getAvailability: vi.fn(), listBookings: vi.fn(), generateIdempotencyKey: () => 'schedule-key',
}));

const openReservation = vi.fn();
const jamboree: Resource = {
  id: 'room', name: 'Jamboree', type: 'ROOM', capacity: 6, status: 'AVAILABLE', description: null,
  zone: { id: 'a', name: 'West', floor: '2', building: 'Annex' }, department: null, utilizationThreshold: 80, mapPosition: null,
};
const day = '2026-12-19';
const startTime = '2026-12-19T02:00:00.000Z';
const endTime = '2026-12-19T02:30:00.000Z';
const availability: Availability = {
  resourceId: jamboree.id, date: day, timezone: 'Asia/Ho_Chi_Minh', resourceStatus: 'AVAILABLE',
  operatingWindows: [{ startTime, endTime }], availableSlots: [{ startTime, endTime }],
};

const page = <T,>(items: T[]) => ({
  items, page: { number: 0, size: 12, totalElements: items.length, totalPages: 1, first: true, last: true },
});

const reserve = (id: string, title: string, userId: string): BookingRecord => ({
  id, resource: jamboree, user: { id: userId, username: userId, fullName: userId },
  createdBy: { id: 'manager', username: 'manager', fullName: 'Manager' }, startTime, endTime,
  status: 'CONFIRMED', purpose: title, createdAt: startTime, cancelledBy: null, cancelReason: null,
});

function renderPlanner(element: React.ReactNode) {
  return render(<MemoryRouter><Routes><Route element={<Outlet context={{
    bookingRevision: 0, onOpenBookingModal: openReservation,
  }} />}><Route index element={element} /></Route></Routes></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  screenCache.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-19T01:00:00.000Z'));
  vi.mocked(listResources).mockResolvedValue(page([jamboree]));
  vi.mocked(listZones).mockResolvedValue([]);
  vi.mocked(listDepartments).mockResolvedValue([]);
  vi.mocked(getAvailability).mockResolvedValue(availability);
  vi.mocked(listBookings).mockResolvedValue(page([]));
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('resource schedule', () => {

  it('explains closing time and skips a closed day on demand, ignoring suspended resources', async () => {
    vi.setSystemTime(new Date('2026-12-19T13:00:00Z'));
    vi.mocked(listResources).mockResolvedValue(page([jamboree, { ...jamboree, id: 'paused', status: 'SUSPENDED' }]));
    vi.mocked(getAvailability).mockImplementation(async (_, date) => ({
      ...availability, date, availableSlots: date === '2026-12-21'
        ? [{ startTime: '2026-12-21T02:00:00Z', endTime: '2026-12-21T02:30:00Z' }] : [],
    }));
    renderPlanner(<Schedule />);
    await screen.findByText(/Booking hours have ended/);
    expect(getAvailability).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Find next available day' }));
    await screen.findByRole('button', { name: 'Book Jamboree at 09:00' });
    expect(vi.mocked(getAvailability).mock.calls).toEqual([day, '2026-12-20', '2026-12-21', '2026-12-21'].map(d => ['room', d]));
    expect(screen.queryByText(/Booking hours have ended/)).toBeNull();
  });

  it('retries an unavailable date and stops searching at the booking horizon', async () => {
    vi.mocked(getAvailability).mockResolvedValue({ ...availability, availableSlots: [] })
      .mockResolvedValueOnce({ ...availability, availableSlots: [] }).mockRejectedValueOnce(new Error('offline'));
    renderPlanner(<Schedule />);
    fireEvent.click(await screen.findByRole('button', { name: 'Find next available day' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry search' }));
    for (let week = 1; week <= 4; week++) {
      const more = await screen.findByRole('button', { name: 'Search further' });
      expect(getAvailability).toHaveBeenCalledTimes(2 + 7 * week);
      fireEvent.click(more);
    }
    await screen.findByText(/end of the booking window/);
    expect(getAvailability).toHaveBeenLastCalledWith('room', '2027-01-18');
    expect(getAvailability).toHaveBeenCalledTimes(32);
  });

  it('discards a pending lookup when the user changes dates', async () => {
    let finish!: (value: Availability) => void;
    vi.mocked(getAvailability).mockResolvedValueOnce({ ...availability, availableSlots: [] })
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    renderPlanner(<Schedule />);
    fireEvent.click(await screen.findByRole('button', { name: 'Find next available day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    await screen.findByText(/Sunday, 20 Dec 2026/);
    finish({ ...availability, availableSlots: [] });
    await screen.findByText('Jamboree');
    expect(getAvailability).toHaveBeenCalledTimes(3);
  });
  it('applies the staged category with the other filters and clears back to the defaults', async () => {
    const user = userEvent.setup();
    vi.mocked(listDepartments).mockResolvedValue([{ id: 'engineering', name: 'Engineering', createdAt: startTime }]);
    vi.mocked(listZones).mockResolvedValue([{ ...jamboree.zone!, floorMapUrl: null }]);
    const firstPage = page([jamboree]);
    vi.mocked(listResources).mockResolvedValueOnce({ ...firstPage, page: { ...firstPage.page, last: false } });
    renderPlanner(<Schedule />);
    await user.click(await screen.findByRole('button', { name: 'Next', exact: true }));
    await waitFor(() => expect(listResources).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })));

    const filters = within(screen.getByRole('form', { name: 'Schedule filters' }));
    expect(filters.getAllByRole('button').slice(-2).map(button => button.textContent?.trim())).toEqual(['Search', 'Clear filters']);
    await user.click(filters.getByRole('button', { name: 'Category' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Engineering' }));
    await user.click(filters.getByRole('button', { name: 'Location' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'West · Annex' }));
    await user.click(filters.getByRole('button', { name: 'Resource type' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Desk' }));
    await user.type(filters.getByRole('searchbox'), '  Jamboree  ');
    await user.click(filters.getByRole('button', { name: 'Date' }));
    await user.click(screen.getByRole('button', { name: '20 Dec 2026' }));
    await user.type(filters.getByLabelText('Capacity'), '6');
    expect(listResources).toHaveBeenCalledTimes(2);

    await user.click(filters.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(listResources).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 0, q: 'Jamboree', zoneId: 'a', type: 'DESK', departmentId: 'engineering', minCapacity: 6,
    })));
    await waitFor(() => expect(getAvailability).toHaveBeenLastCalledWith(jamboree.id, '2026-12-20'));

    await user.click(filters.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(listResources).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 0, q: undefined, zoneId: undefined, type: 'ROOM', departmentId: undefined, minCapacity: undefined,
    })));
    expect((filters.getByLabelText('Date', { selector: 'input' }) as HTMLInputElement).value).toBe(day);
    expect((filters.getByLabelText('Category', { selector: 'select' }) as HTMLSelectElement).value).toBe('');
    expect((filters.getByRole('searchbox') as HTMLInputElement).value).toBe('');
  });

  it('keeps the other filters available when categories cannot load', async () => {
    vi.mocked(listDepartments).mockRejectedValueOnce(new Error('Offline'));
    renderPlanner(<Schedule />);
    await screen.findByText('Categories unavailable', { selector: 'option' });
    expect((screen.getByLabelText('Category', { selector: 'select' }) as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Search' }) as HTMLButtonElement).disabled).toBe(false);
    await screen.findByRole('button', { name: 'Book Jamboree at 09:00' });
  });

  it('confirms the exact selected room and half-hour and refreshes the booked cell', async () => {
    vi.mocked(getAvailability).mockResolvedValueOnce(availability).mockResolvedValueOnce(availability)
      .mockResolvedValueOnce({ ...availability, availableSlots: [], reservedSlots: [{ startTime, endTime }] });
    vi.mocked(createBooking).mockResolvedValue(reserve('new-booking', 'Planning', 'owner'));
    const user = userEvent.setup();
    render(<MemoryRouter><Routes><Route element={<AppLayout />}><Route index element={<Schedule />} /></Route></Routes></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Book Jamboree at 09:00' }));
    const form = within(screen.getByRole('dialog', { name: 'New reservation' }));
    expect((form.getByLabelText('Resource', { selector: 'select' }) as HTMLSelectElement).value).toBe('room');
    expect((form.getByLabelText('Date', { selector: 'input' }) as HTMLInputElement).value).toBe(day);
    await waitFor(() => expect((form.getByLabelText('Start time', { selector: 'select' }) as HTMLSelectElement).value).toBe(startTime));
    expect((form.getByLabelText('End time', { selector: 'select' }) as HTMLSelectElement).value).toBe(endTime);
    await user.click(form.getByRole('button', { name: 'Confirm reservation' }));
    expect(createBooking).toHaveBeenCalledExactlyOnceWith({ resourceId: 'room', startTime, endTime }, 'schedule-key');
    await screen.findByRole('button', { name: 'Reserved Jamboree, 09:00–09:30' });
  });

  it('groups reserved half-hours and shows room metadata on hover without opening the booking form', async () => {
    const user = userEvent.setup();
    vi.mocked(listZones).mockResolvedValue([{ ...jamboree.zone!, floorMapUrl: '/west-plan.png' }]);
    vi.mocked(getAvailability).mockResolvedValue({
      ...availability,
      operatingWindows: [{ startTime, endTime: '2026-12-19T04:00:00.000Z' }],
      reservedSlots: [{ startTime: endTime, endTime: '2026-12-19T03:30:00.000Z' }],
    });
    renderPlanner(<Schedule />);
    const reserved = await screen.findByRole('button', { name: 'Reserved Jamboree, 09:30–10:30' });
    expect(reserved.textContent).toBe('-');
    expect(reserved.closest('td')?.colSpan).toBe(2);
    expect(screen.getAllByRole('button', { name: /Reserved Jamboree/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Book Jamboree at 09:30' })).toBeNull();
    expect(screen.queryByRole('img', { name: /floor map/i })).toBeNull();
    await user.hover(reserved);
    await screen.findByRole('tooltip');
    expect(screen.getByText('Another user', { selector: 'dd' })).toBeTruthy();
    expect(screen.getByText('Annex · 2 · West')).toBeTruthy();
    expect(screen.getByText('6 seats', { selector: 'dd' })).toBeTruthy();
    expect(screen.getByRole('img', { name: '2D floor map for West' }).getAttribute('src')).toBe('/west-plan.png');
    await user.click(reserved);
    expect(openReservation).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'View 2D floor map for Jamboree' }));
    const map = await screen.findByRole('dialog', { name: 'Floor map for Jamboree' });
    expect(within(map).getByRole('img', { name: '2D floor map for West' })).toBeTruthy();
  });

  it('names the booker on a reserved cell only when the bookings API returns that booking to the caller', async () => {
    const user = userEvent.setup();
    const reservedEnd = '2026-12-19T03:30:00.000Z';
    vi.mocked(getAvailability).mockResolvedValue({
      ...availability, operatingWindows: [{ startTime, endTime: '2026-12-19T04:00:00.000Z' }],
      reservedSlots: [{ startTime: endTime, endTime: reservedEnd }],
    });
    vi.mocked(listBookings).mockResolvedValue(page([{ ...reserve('visible', 'Sync', 'colleague'),
      user: { id: 'colleague', username: 'colleague', fullName: 'Lan Tran', role: 'EMPLOYEE', email: 'lan@alloca.test' },
      startTime: endTime, endTime: reservedEnd }]));
    renderPlanner(<Schedule />);
    expect(listBookings).toHaveBeenCalledWith(expect.objectContaining({
      status: 'CONFIRMED', from: '2026-12-18T17:00:00.000Z', to: '2026-12-19T17:00:00.000Z',
    }));
    await user.hover(await screen.findByRole('button', { name: 'Reserved Jamboree, 09:30–10:30' }));
    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('Reserved by Lan Tran · lan@alloca.test');
  });

  it('keeps the time grid visible while availability loads', async () => {
    renderPlanner(<Schedule />);
    const timeline = screen.getByRole('region', { name: 'Resource availability timeline' });
    expect(timeline.getAttribute('aria-busy')).toBe('true');
    expect(within(timeline).getByRole('columnheader', { name: '09:00' })).toBeTruthy();
    expect(within(timeline).queryByRole('button', { name: /Book Jamboree/ })).toBeNull();
    await within(timeline).findByRole('button', { name: 'Book Jamboree at 09:00' });
    expect(timeline.getAttribute('aria-busy')).toBe('false');
  });

  it('opens the existing booking form with a free slot and does not offer closed slots', async () => {
    renderPlanner(<Schedule />);
    const slot = await screen.findByRole('button', { name: 'Book Jamboree at 09:00' });
    expect(screen.getAllByRole('button', { name: /Book Jamboree/ })).toHaveLength(1);
    fireEvent.click(slot);
    expect(openReservation).toHaveBeenCalledWith({ resourceId: 'room', resource: jamboree, date: day, startTime, endTime });
  });

  it('keeps failed availability out of the booking flow and lets the user retry', async () => {
    vi.mocked(getAvailability).mockRejectedValueOnce(new Error('Offline'));
    renderPlanner(<Schedule />);
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: /Book Jamboree/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retry availability' }));
    await screen.findByRole('button', { name: 'Book Jamboree at 09:00' });
  });

  it('shows unavailable and suspended slots without offering either as bookable', async () => {
    vi.mocked(listResources).mockResolvedValue(page([
      jamboree, { ...jamboree, id: 'paused', name: 'Paused room', status: 'SUSPENDED' },
    ]));
    vi.mocked(getAvailability).mockResolvedValue({
      ...availability, availableSlots: [],
    });
    renderPlanner(<Schedule />);
    const unavailable = await screen.findByRole('row', { name: /Jamboree/ });
    expect(within(unavailable).getByText('Unavailable').closest('td')?.dataset.slot).toBe('busy');
    expect(screen.getByText('Resource suspended').closest('td')?.dataset.slot).toBe('suspended');
    expect(screen.queryByRole('button', { name: /Book Jamboree|Book Paused/ })).toBeNull();
    expect(getAvailability).toHaveBeenCalledTimes(1);
  });
});

describe('personal calendar', () => {
  it('asks for the signed-in owner, includes delegated bookings and excludes other owners', async () => {
    vi.mocked(listBookings).mockResolvedValue(page([
      reserve('own', 'Planning with Finance', 'owner'),
      reserve('foreign', 'Private booking', 'other'),
    ]));
    renderPlanner(<MyCalendar />);
    const agenda = screen.getByRole('complementary', { name: 'Saturday 19 December' });
    await within(agenda).findByText('Planning with Finance');
    expect(screen.queryByText('Private booking')).toBeNull();
    expect(listBookings).toHaveBeenCalledWith(expect.objectContaining({ userId: 'owner', page: 0 }));
  });

  it('loads the displayed month and restores the current month through Today', async () => {
    renderPlanner(<MyCalendar />);
    await screen.findByText('No reservations for this day.');
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await screen.findByRole('heading', { name: 'January 2027' });
    await waitFor(() => expect(listBookings).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    await screen.findByRole('heading', { name: 'December 2026' });
  });

  it('shows a selected day without refetching the month and can retry a failed month request', async () => {
    vi.mocked(listBookings).mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce(page([
      { ...reserve('later', 'Project check-in', 'owner'), startTime: '2026-12-21T02:00:00Z', endTime: '2026-12-21T02:30:00Z' },
    ]));
    renderPlanner(<MyCalendar />);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Monday 21 December, 1 reservation' }));
    await within(screen.getByRole('complementary', { name: 'Monday 21 December' })).findByText('Project check-in');
    expect(listBookings).toHaveBeenCalledTimes(2);
  });

  it('filters by resource type, renders cancelled bookings with cancelled styling, and updates day from Next 7 days', async () => {
    const deskCancelled = {
      ...reserve('desk-cancel', 'Desk standup', 'owner'),
      status: 'CANCELLED' as const,
      startTime: '2026-12-19T04:00:00Z',
      endTime: '2026-12-19T05:00:00Z',
      resource: { ...reserve('desk-cancel', 'Desk standup', 'owner').resource, id: 'res-desk', name: 'Focus Desk 04', type: 'DESK' as const },
    };
    const roomUpcoming = {
      ...reserve('room-next', 'Design review', 'owner'),
      startTime: '2026-12-21T02:00:00Z',
      endTime: '2026-12-21T03:00:00Z',
    };
    vi.mocked(listBookings).mockResolvedValue(page([deskCancelled, roomUpcoming]));

    renderPlanner(<MyCalendar />);
    const agenda = screen.getByRole('complementary', { name: 'Saturday 19 December' });
    const cancelledLink = await within(agenda).findByRole('link', { name: 'Focus Desk 04' });
    expect(cancelledLink.getAttribute('data-cancelled')).toBe('true');

    // Next 7 days counts only active (non-cancelled) bookings: 1 total (Monday 21 Dec).
    const next7 = screen.getByRole('complementary', { name: 'Next 7 days' });
    expect(next7.querySelector('.calendar-next7-total')?.textContent).toBe('1');

    // Clicking Monday in Next 7 days selects Monday 21 December in the agenda.
    fireEvent.click(within(next7).getByRole('button', { name: /Mon, Monday 21 December, 1 reservation/i }));
    await within(screen.getByRole('complementary', { name: 'Monday 21 December' })).findByText('Design review');

    // Filtering to Desks hides the room reservation on Monday and reveals 0 active in Next 7 days.
    fireEvent.click(screen.getByRole('button', { name: 'Desks' }));
    await within(screen.getByRole('complementary', { name: 'Monday 21 December' })).findByText('No reservations for this day.');
  });
});
