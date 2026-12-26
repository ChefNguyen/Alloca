import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { clearSession } from '../src/lib/authStorage';
import { screenCache } from '../src/lib/screenCache';
import { MyBookings } from '../src/pages/MyBookings';
import { MyCalendar } from '../src/pages/MyCalendar';
import { Schedule } from '../src/pages/Schedule';
import { getAvailability, getBookingStatusCounts, listBookings, type Availability, type BookingRecord } from '../src/services/bookingApi';
import { listDepartments, listResources, listZones } from '../src/services/resourceApi';
import type { Resource } from '../src/types/api';

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'owner', username: 'owner', fullName: 'Owner', role: 'EMPLOYEE', department: null },
    role: 'EMPLOYEE',
    isAuthenticated: true,
  }),
}));
vi.mock('../src/services/resourceApi', () => ({
  listResources: vi.fn(),
  listZones: vi.fn(),
  listDepartments: vi.fn(),
}));
vi.mock('../src/services/bookingApi', () => ({
  getAvailability: vi.fn(),
  listBookings: vi.fn(),
  getBookingStatusCounts: vi.fn(),
  getBooking: vi.fn(),
  cancelBooking: vi.fn(),
  generateIdempotencyKey: () => 'key-1',
}));

const room: Resource = {
  id: 'room-1', name: 'Lotus Boardroom', type: 'ROOM', capacity: 8, status: 'AVAILABLE', description: null,
  zone: { id: 'z1', name: 'East', floor: '3', building: 'Tower A' }, department: null, utilizationThreshold: 80, mapPosition: null,
};
const day = '2026-12-19';
const startTime = '2026-12-19T02:00:00.000Z';
const endTime = '2026-12-19T02:30:00.000Z';
const availability: Availability = {
  resourceId: room.id, date: day, timezone: 'Asia/Ho_Chi_Minh', resourceStatus: 'AVAILABLE',
  operatingWindows: [{ startTime, endTime }], availableSlots: [{ startTime, endTime }],
};
const booking: BookingRecord = {
  id: 'b-1', resource: room,
  user: { id: 'owner', username: 'owner', fullName: 'Owner' },
  createdBy: { id: 'owner', username: 'owner', fullName: 'Owner' },
  startTime, endTime, status: 'CONFIRMED', purpose: 'Sprint sync',
  createdAt: startTime, cancelledBy: null, cancelReason: null,
};
const pageOf = <T,>(items: T[]) => ({
  items, page: { number: 0, size: 10, totalElements: items.length, totalPages: 1, first: true, last: true },
});

function renderInWorkspace(element: React.ReactNode) {
  return render(
    <MemoryRouter>
      <Routes>
        <Route element={<Outlet context={{ bookingRevision: 0, refreshRevision: 0, onOpenBookingModal: vi.fn() }} />}>
          <Route index element={element} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  screenCache.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-19T01:00:00.000Z'));
  vi.mocked(listResources).mockResolvedValue(pageOf([room]));
  vi.mocked(listZones).mockResolvedValue([room.zone]);
  vi.mocked(listDepartments).mockResolvedValue([]);
  vi.mocked(getAvailability).mockResolvedValue(availability);
  vi.mocked(listBookings).mockResolvedValue(pageOf([booking]));
  vi.mocked(getBookingStatusCounts).mockResolvedValue({ CONFIRMED: 1, COMPLETED: 0, CANCELLED: 0 });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('screen SWR caching', () => {
  it('renders Schedule immediately from cache on revisit while revalidating in the background', async () => {
    const first = renderInWorkspace(<Schedule />);
    expect(await screen.findByText('Lotus Boardroom')).toBeTruthy();
    first.unmount();

    const pending = Promise.withResolvers<ReturnType<typeof pageOf<Resource>>>();
    vi.mocked(listResources).mockReturnValueOnce(pending.promise);
    renderInWorkspace(<Schedule />);

    expect(screen.getByText('Lotus Boardroom')).toBeTruthy();
    expect(listResources).toHaveBeenCalledTimes(2);
    pending.resolve(pageOf([room]));
  });

  it('renders MyCalendar and MyBookings immediately from cache on revisit while revalidating', async () => {
    const calFirst = renderInWorkspace(<MyCalendar />);
    expect(await screen.findByText('Sprint sync')).toBeTruthy();
    calFirst.unmount();

    const pendingCal = Promise.withResolvers<ReturnType<typeof pageOf<BookingRecord>>>();
    vi.mocked(listBookings).mockReturnValueOnce(pendingCal.promise);
    const calSecond = renderInWorkspace(<MyCalendar />);
    expect(screen.getByText('Sprint sync')).toBeTruthy();
    pendingCal.resolve(pageOf([booking]));
    calSecond.unmount();

    const listFirst = renderInWorkspace(<MyBookings />);
    expect(await screen.findByText(/Lotus Boardroom/)).toBeTruthy();
    listFirst.unmount();

    const pendingList = Promise.withResolvers<ReturnType<typeof pageOf<BookingRecord>>>();
    vi.mocked(listBookings).mockReturnValueOnce(pendingList.promise);
    renderInWorkspace(<MyBookings />);
    expect(screen.getByText(/Lotus Boardroom/)).toBeTruthy();
    pendingList.resolve(pageOf([booking]));
  });

  it('discards cached entries automatically when the auth session changes', () => {
    screenCache.set('schedule:test', { ok: true });
    expect(screenCache.get('schedule:test')).toEqual({ ok: true });
    clearSession();
    expect(screenCache.get('schedule:test')).toBeUndefined();
  });
});
