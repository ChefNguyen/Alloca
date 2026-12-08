import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Header } from '../src/components/layout/Header';
import { Sidebar } from '../src/components/layout/Sidebar';
import { notificationApi } from '../src/services/notificationApi';

vi.mock('../src/context/SidebarContext', () => ({
  useSidebar: () => ({ sidebarWidth: 240, isExpanded: true, toggleCollapse: vi.fn() }),
}));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user', fullName: 'Test User' }, role: 'ADMIN', logout: vi.fn() }),
}));
vi.mock('../src/services/notificationApi', () => ({ notificationApi: { list: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() } }));
const record = { id: 'one', type: 'BOOKING_CONFIRMED', title: 'Booking confirmed', message: 'Room booked', bookingId: 'booking', alertId: null, isRead: false, readAt: null, createdAt: '2030-01-01T00:00:00Z' };
const page = (items: any[], count: number) => ({ items, page: { number: 0, size: 10, totalElements: count, totalPages: 1, first: true, last: true } });
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(notificationApi.list).mockImplementation(async (_page, read) => read === false ? page([record], 2) : page([record], 1));
  vi.mocked(notificationApi.markAllRead).mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('header notifications', () => {
  it('keeps sidebar navigation and shows server unread total', async () => {
    const user = userEvent.setup(); const reserve = vi.fn();
    render(<MemoryRouter><Sidebar /><Header onOpenBookingModal={reserve} /></MemoryRouter>);
    expect(within(screen.getByRole('complementary')).queryByRole('button', { name: /notifications/i })).toBeNull();
    await user.click(screen.getByRole('button', { name: /reserve space/i })); expect(reserve).toHaveBeenCalledOnce();
    const bell = await screen.findByRole('button', { name: 'Notifications, 2 unread' });
    await user.click(bell);
    expect(await screen.findByText('Room booked')).toBeTruthy();
    expect(screen.getByText('Unread')).toBeTruthy();
    vi.mocked(notificationApi.list).mockImplementation(async (_page, read) => read === false ? page([], 0) : page([{ ...record, isRead: true }], 1));
    await user.click(screen.getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy());
    expect(notificationApi.markAllRead).toHaveBeenCalledOnce();
    await user.keyboard('{Escape}'); expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull();
  });
  it('displays the UTC instant in cancellation notifications in Vietnam time', async () => {
    const cancelled = { ...record, type: 'BOOKING_CANCELLED', message: 'Room (2030-01-01T00:00:00Z) cancelled by Manager. Reason: 2030-01-01T00:00:00Z' };
    vi.mocked(notificationApi.list).mockResolvedValue(page([cancelled], 1));
    render(<Header onOpenBookingModal={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: /Notifications/ }));
    expect(await screen.findByText('Room (01 Jan 2030 07:00 UTC+7) cancelled by Manager. Reason: 2030-01-01T00:00:00Z')).toBeTruthy();
  });
  it('shows errors and allows retry without fabricating success', async () => {
    const user = userEvent.setup();
    vi.mocked(notificationApi.list).mockRejectedValue(new Error('offline'));
    render(<Header onOpenBookingModal={vi.fn()} />);
    const bell = await screen.findByRole('button', { name: 'Notifications, unread count unavailable' });
    await user.click(bell);
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load notifications');
    vi.mocked(notificationApi.list).mockResolvedValue(page([], 0));
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No notifications yet.')).toBeTruthy();
  });
});
