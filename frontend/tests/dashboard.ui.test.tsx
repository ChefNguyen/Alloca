import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Dashboard } from '../src/pages/Dashboard';
import * as resourceApi from '../src/services/resourceApi';
import * as bookingApi from '../src/services/bookingApi';
import { analyticsApi } from '../src/services/analyticsApi';

const state = vi.hoisted(() => ({ revision: 0, openModal: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', username: 'testuser', fullName: 'Test User', role: 'EMPLOYEE', department: null },
    isAuthenticated: true,
  }),
}));

vi.mock('react-router-dom', async (original) => ({
  ...(await original<typeof import('react-router-dom')>()),
  useOutletContext: () => ({ bookingRevision: state.revision, onOpenBookingModal: state.openModal }),
}));

vi.mock('../src/services/resourceApi', () => ({
  listResources: vi.fn(),
}));

vi.mock('../src/services/bookingApi', () => ({
  listBookings: vi.fn(),
  searchBookingResources: vi.fn(),
  searchBookingOwners: vi.fn(),
  getAvailability: vi.fn(),
  createBooking: vi.fn(),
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

  it('requests analytics using local dates accepted by the backend', async () => {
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
