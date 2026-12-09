import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NotificationBell } from '../src/components/layout/NotificationBell';
import { notificationApi } from '../src/services/notificationApi';

const state = vi.hoisted(() => ({ user: { id: 'a' } }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('../src/services/notificationApi', () => ({ notificationApi: { list: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() } }));
const page = (count: number) => ({ items: [], page: { number: 0, size: 1, totalElements: count, totalPages: 1, first: true, last: true } });
beforeEach(() => { vi.resetAllMocks(); state.user = { id: 'a' }; });
afterEach(cleanup);
it('discards unread count from a previous user', async () => {
  let resolveOld!: (value: ReturnType<typeof page>) => void;
  vi.mocked(notificationApi.list).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
    .mockResolvedValue(page(3));
  const view = render(<NotificationBell />);
  state.user = { id: 'b' }; view.rerender(<NotificationBell />);
  expect(await screen.findByRole('button', { name: 'Notifications, 3 unread' })).toBeTruthy();
  resolveOld(page(99));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Notifications, 99 unread' })).toBeNull());
});
it('does not show successful read when the server rejects it', async () => {
  const user = userEvent.setup();
  vi.mocked(notificationApi.list).mockResolvedValue(page(1));
  vi.mocked(notificationApi.markAllRead).mockRejectedValue(new Error('offline'));
  render(<NotificationBell />);
  await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
  await user.click(screen.getByRole('button', { name: 'Mark all as read' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Could not update');
  expect(screen.getByRole('button', { name: 'Notifications, 1 unread' })).toBeTruthy();
});
