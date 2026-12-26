import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../src/pages/Dashboard';
import { screenCache } from '../src/lib/screenCache';
import * as resourceApi from '../src/services/resourceApi';
import * as bookingApi from '../src/services/bookingApi';
import { analyticsApi } from '../src/services/analyticsApi';

const state = vi.hoisted(() => ({ revision: 0, openModal: vi.fn(), role: 'EMPLOYEE' }));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', username: 'testuser', fullName: 'Test User', role: state.role, department: null },
    role: state.role,
    isAuthenticated: true,
  }),
}));

vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useOutletContext: () => ({ bookingRevision: state.revision, onOpenBookingModal: state.openModal }),
}));

vi.mock('../src/services/resourceApi', () => ({
  listResources: vi.fn(), getCurrentAvailability: vi.fn(),
}));

vi.mock('../src/services/bookingApi', () => ({
  listBookings: vi.fn(),
  searchBookingResources: vi.fn(),
  searchBookingOwners: vi.fn(),
  getAvailability: vi.fn(),
  createBooking: vi.fn(),
  generateIdempotencyKey: vi.fn(() => 'dash-idem-1'),
}));

vi.mock('../src/services/analyticsApi', () => ({
  analyticsApi: {
    getUtilization: vi.fn(),
    getBookingTrends: vi.fn(),
  },
}));

const mockZone = { id: 'z1', name: 'West Wing', floor: 'Level 03', building: 'Acme Space' };
const mockResource1 = {
  id: 'res-1',
  name: 'Boardroom West 301',
  type: 'ROOM' as const,
  capacity: 12,
  status: 'AVAILABLE' as const,
  description: 'Main executive boardroom',
  zone: mockZone,
  department: null,
  utilizationThreshold: 85,
  mapPosition: null,
};

const mockResource2 = {
  id: 'res-2',
  name: 'Focus Desk 12',
  type: 'DESK' as const,
  capacity: 1,
  status: 'AVAILABLE' as const,
  description: 'Individual desk',
  zone: mockZone,
  department: null,
  utilizationThreshold: 85,
  mapPosition: null,
};

const mockBooking1 = {
  id: 'bk-1',
  resource: mockResource1,
  user: { id: 'u1', username: 'sarah.chen', fullName: 'Sarah Chen', role: 'EMPLOYEE' as const },
  createdBy: { id: 'u1', username: 'sarah.chen', fullName: 'Sarah Chen', role: 'EMPLOYEE' as const },
  startTime: new Date(Date.now() + 3600000).toISOString(),
  endTime: new Date(Date.now() + 7200000).toISOString(),
  status: 'CONFIRMED' as const,
  purpose: 'Strategic sync',
  createdAt: new Date().toISOString(),
};

beforeEach(() => {
  vi.resetAllMocks();
  screenCache.clear();
  state.role = 'EMPLOYEE';
  vi.mocked(bookingApi.generateIdempotencyKey).mockReturnValue('dash-idem-1');
  vi.mocked(resourceApi.getCurrentAvailability).mockResolvedValue([
    { resourceId: 'res-1', state: 'AVAILABLE' }, { resourceId: 'res-2', state: 'AVAILABLE' },
  ]);
  vi.mocked(resourceApi.listResources).mockResolvedValue({
    items: [mockResource1, mockResource2],
    page: { number: 0, size: 100, totalElements: 2, totalPages: 1, first: true, last: true },
  });
  vi.mocked(bookingApi.listBookings).mockResolvedValue({
    items: [mockBooking1 as any],
    page: { number: 0, size: 100, totalElements: 1, totalPages: 1, first: true, last: true },
  });
  vi.mocked(bookingApi.getAvailability).mockResolvedValue({
    resourceId: 'res-1',
    date: '2026-11-11',
    timezone: 'Asia/Ho_Chi_Minh',
    resourceStatus: 'AVAILABLE',
    operatingWindows: [],
    availableSlots: [],
  });
  vi.mocked(analyticsApi.getUtilization).mockResolvedValue({
    from: '2026-11-05',
    to: '2026-11-12',
    timezone: 'Asia/Ho_Chi_Minh',
    metrics: [
      {
        resource: mockResource1,
        scheduledMinutes: 180,
        operatingMinutes: 480,
        utilizationPercent: 65,
      },
    ],
  });
  vi.mocked(analyticsApi.getBookingTrends).mockResolvedValue({
    from: '2026-11-05',
    to: '2026-11-12',
    timezone: 'Asia/Ho_Chi_Minh',
    points: [
      { date: '2026-11-05', confirmedCount: 3, completedCount: 1, cancelledCount: 0 },
      { date: '2026-11-06', confirmedCount: 4, completedCount: 2, cancelledCount: 1 },
    ],
  });
});

afterEach(cleanup);

describe('Dashboard component with live API integration', () => {
  it('includes later pages in the directory and today’s bookings', async () => {
    const first = { number: 0, size: 1, totalElements: 2, totalPages: 2, first: true, last: false };
    const last = { ...first, number: 1, first: false, last: true };
    vi.mocked(resourceApi.listResources)
      .mockResolvedValueOnce({ items: [mockResource1], page: first })
      .mockResolvedValueOnce({ items: [mockResource2], page: last });
    vi.mocked(bookingApi.listBookings)
      .mockResolvedValueOnce({ items: [{ ...mockBooking1, id: 'other', resource: mockResource2 } as any], page: first })
      .mockResolvedValueOnce({ items: [mockBooking1 as any], page: last });
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    await screen.findByTitle('Boardroom West 301');
    expect(screen.queryByTitle('Focus Desk 12')).toBeTruthy();
    expect(screen.getByText('100% ready')).toBeTruthy();
    expect(await screen.findByText(/Sarah Chen/)).toBeTruthy();
  });

  it('shows a zero total for an empty directory', async () => {
    vi.mocked(resourceApi.listResources).mockResolvedValue({
      items: [], page: { number: 0, size: 100, totalElements: 0, totalPages: 0, first: true, last: true },
    });
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    const spacePicker = await screen.findByRole('button', { name: 'Selected space' });
    await waitFor(() => expect(spacePicker.textContent).toBe('No spaces available'));
    expect(screen.getByText('/ 0 workspaces')).toBeTruthy();
    expect(screen.getByText('0% ready')).toBeTruthy();
  });

  it('loads real workspaces and displays available spaces metric', async () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(resourceApi.listResources).toHaveBeenCalled();
    });

    expect(await screen.findByTitle('Boardroom West 301')).toBeTruthy();
    expect(screen.getByTitle('Focus Desk 12')).toBeTruthy();

    expect(screen.getByText('100% ready')).toBeTruthy();
    expect(screen.getByText('/ 2 workspaces')).toBeTruthy();
  });

  it('filters workspaces by type tabs', async () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    await screen.findByTitle('Boardroom West 301');

    fireEvent.click(screen.getByRole('button', { name: 'Desks' }));

    expect(screen.getByTitle('Focus Desk 12')).toBeTruthy();
    expect(screen.queryByTitle('Boardroom West 301')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'All Spaces' }));
    expect(screen.getByTitle('Boardroom West 301')).toBeTruthy();
    expect(screen.getByTitle('Focus Desk 12')).toBeTruthy();
  });

  it.each(['EMPLOYEE', 'MANAGER'])('skips restricted reports for %s without a department', async role => {
    state.role = role;
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    await screen.findByTitle('Boardroom West 301');
    expect(analyticsApi.getUtilization).not.toHaveBeenCalled();
    expect(analyticsApi.getBookingTrends).not.toHaveBeenCalled();
    expect(screen.queryByText(/Utilization Rate/)).toBeNull();
    expect(screen.queryByText('Weekly Frequency')).toBeNull();
  });

  it('preserves quick booking selections and refreshes bookings on success', async () => {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    await screen.findByTitle('Boardroom West 301');
    const tomorrow = screen.getByText(/Tomorrow/, { selector: 'option' }) as HTMLOptionElement;
    const date = tomorrow.value;
    const startTime = date + 'T02:00:00.000Z';
    const endTime = date + 'T02:30:00.000Z';
    vi.mocked(bookingApi.getAvailability).mockResolvedValue({
      resourceId: 'res-1', date, timezone: 'Asia/Ho_Chi_Minh', resourceStatus: 'AVAILABLE',
      operatingWindows: [], availableSlots: [{ startTime, endTime }],
    });
    vi.mocked(bookingApi.createBooking).mockResolvedValue(mockBooking1 as any);
    fireEvent.change(tomorrow.parentElement!, { target: { value: date } });
    fireEvent.change(screen.getByText('09:00 AM', { selector: 'option' }).parentElement!, { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: '30m' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Allocation' }));
    expect(bookingApi.getAvailability).toHaveBeenCalledWith('res-1', date);
    await waitFor(() => expect((screen.getByLabelText('End time', { selector: 'select' }) as HTMLSelectElement).value).toBe(endTime));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reservation' }));
    await waitFor(() => expect(bookingApi.listBookings).toHaveBeenCalledTimes(2));
    expect(bookingApi.createBooking).toHaveBeenCalledWith({ resourceId: 'res-1', startTime, endTime }, 'dash-idem-1');
  });

  it('requests analytics using local dates accepted by the backend', async () => {
    state.role = 'ADMIN';
    render(<MemoryRouter><Dashboard /></MemoryRouter>);

    await waitFor(() => {
      expect(analyticsApi.getUtilization).toHaveBeenCalled();
      expect(analyticsApi.getBookingTrends).toHaveBeenCalled();
    });
    const utilization = vi.mocked(analyticsApi.getUtilization).mock.calls[0][0];
    const trends = vi.mocked(analyticsApi.getBookingTrends).mock.calls[0][0];
    expect(utilization.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(utilization.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(trends).toEqual(utilization);
  });

  it('displays real analytics utilization and telemetry', async () => {
    state.role = 'ADMIN';
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText('65%')).toBeTruthy();
    expect(screen.getByText(/Sarah Chen/)).toBeTruthy();
  });

  it('allows opening booking modal for a workspace', async () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    await screen.findByTitle('Boardroom West 301');

    const bookButton = screen.getByRole('button', { name: 'Book this Space' });
    fireEvent.click(bookButton);

    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

it.each(['BOOKED', 'CLOSED', 'SUSPENDED'] as const)('uses live %s state even outside personal booking scope', async state => {
  vi.mocked(resourceApi.getCurrentAvailability).mockResolvedValue([
    { resourceId: 'res-1', state }, { resourceId: 'res-2', state: 'AVAILABLE' },
  ]);
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  await screen.findByTitle('Boardroom West 301');
  expect(screen.getByText('Free: 1 unit')).toBeTruthy();
  expect(screen.getByText('50% ready')).toBeTruthy();
  expect(screen.getByText(state[0] + state.slice(1).toLowerCase())).toBeTruthy();
});

it('distinguishes failed telemetry, utilization and trends from empty values and recovers', async () => {
  state.role = 'ADMIN';
  vi.mocked(bookingApi.listBookings).mockRejectedValueOnce(new Error('offline'));
  vi.mocked(analyticsApi.getUtilization).mockRejectedValueOnce(new Error('offline'));
  vi.mocked(analyticsApi.getBookingTrends).mockRejectedValueOnce(new Error('offline'));
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  await screen.findByTitle('Boardroom West 301');
  expect(screen.queryByText('No upcoming bookings today')).toBeNull();
  expect(screen.queryByText('0%')).toBeNull();
  expect(screen.queryByText('Avg 0 / day')).toBeNull();
  expect(screen.getByRole('alert').textContent).toMatch(/bookings.*utilization.*trends/i);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await screen.findByText('65%');
  expect(screen.getByText(/Sarah Chen/)).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('does not report a free room when availability fails', async () => {
  vi.mocked(resourceApi.getCurrentAvailability).mockRejectedValueOnce(new Error('offline'));
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  await screen.findByTitle('Boardroom West 301');
  expect(screen.queryByText(/Free:/)).toBeNull();
  expect(screen.getByRole('alert').textContent).toMatch(/availability/i);
  expect(screen.queryByRole('button', { name: 'Book now' })).toBeNull();
  expect(screen.getAllByRole('button', { name: 'View times' })).toHaveLength(2);
});

it('offers other times for occupied spaces and blocks a live suspension even with a stale directory', async () => {
  vi.mocked(resourceApi.getCurrentAvailability).mockResolvedValue([
    { resourceId: 'res-1', state: 'SUSPENDED' }, { resourceId: 'res-2', state: 'BOOKED' },
  ]);
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  await screen.findByTitle('Boardroom West 301');
  expect(screen.queryByRole('button', { name: 'Book now' })).toBeNull();
  expect((screen.getByRole('button', { name: 'Book this Space' }) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Confirm Allocation' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'View times' }));
  expect(await screen.findByRole('dialog')).toBeTruthy();
});

it('polls while visible and refreshes immediately on return', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  try {
    render(<MemoryRouter><Dashboard /></MemoryRouter>);
    await screen.findByTitle('Boardroom West 301');
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(bookingApi.listBookings).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue('hidden');
    await act(() => vi.advanceTimersByTimeAsync(30000));
    expect(bookingApi.listBookings).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue('visible');
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(resourceApi.getCurrentAvailability).toHaveBeenCalledTimes(3);
  } finally {
    cleanup();
    visibility.mockRestore();
    vi.useRealTimers();
  }
});

it('keeps the newest availability after an older response arrives late', async () => {
  const slow = Promise.withResolvers<resourceApi.CurrentAvailability[]>();
  vi.mocked(resourceApi.getCurrentAvailability).mockReturnValueOnce(slow.promise);
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  await screen.findByTitle('Boardroom West 301');
  expect(screen.getByText('Loading availability…')).toBeTruthy();
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(await screen.findByText('Free: 2 units')).toBeTruthy();
  await act(async () => slow.resolve([{ resourceId: 'res-1', state: 'BOOKED' }]));
  expect(screen.getByText('Free: 2 units')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('shows empty results only after successful requests', async () => {
  state.role = 'ADMIN';
  vi.mocked(bookingApi.listBookings).mockResolvedValue({
    items: [], page: { number: 0, size: 100, totalElements: 0, totalPages: 0, first: true, last: true },
  });
  vi.mocked(analyticsApi.getUtilization).mockResolvedValue({ from: '', to: '', timezone: 'Asia/Ho_Chi_Minh', metrics: [] });
  render(<MemoryRouter><Dashboard /></MemoryRouter>);
  expect(screen.queryByText('No upcoming bookings today')).toBeNull();
  expect(await screen.findByText('No upcoming bookings today')).toBeTruthy();
  expect(screen.getByText('No operating hours')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
