import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Analytics } from '../src/pages/Analytics';
import { dateAfter } from '../src/lib/bookingTime';

const api = vi.hoisted(() => ({
  getUtilization: vi.fn(), getBookingTrends: vi.fn(), getAlerts: vi.fn(),
  exportUtilizationCsv: vi.fn(),
  listResources: vi.fn(), listDepartments: vi.fn(),
}));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ role: 'ADMIN', user: null }) }));
vi.mock('../src/services/resourceApi', () => api);
vi.mock('../src/services/analyticsApi', () => ({ analyticsApi: api }));

beforeEach(() => {
  vi.resetAllMocks();
  api.listResources.mockResolvedValue({ items: [], page: { totalPages: 0 } });
  api.listDepartments.mockResolvedValue([{ id: 'd', name: 'Engineering' }]);
  api.getUtilization.mockResolvedValue({ metrics: [] });
  api.getBookingTrends.mockResolvedValue({ points: [] });
  api.getAlerts.mockResolvedValue({ items: [], page: { totalPages: 0 } });
});
afterEach(cleanup);

const metric = (name: string, threshold: number) => ({
  resource: { id: name, name, utilizationThreshold: threshold },
  scheduledMinutes: 30, operatingMinutes: 90, utilizationPercent: 33.33,
});

it('ignores earlier report and dropdown responses when the department changes', async () => {
  const oldReport = Promise.withResolvers<unknown>();
  const oldOptions = Promise.withResolvers<unknown>();
  api.getUtilization.mockReturnValueOnce(oldReport.promise).mockResolvedValue({ metrics: [metric('New room', 85)] });
  api.listResources.mockReturnValueOnce(oldOptions.promise);
  render(<Analytics />);
  const department = await screen.findByText('Engineering', { selector: 'option' });
  fireEvent.change(department.parentElement!, { target: { value: 'd' } });
  await screen.findByRole('cell', { name: 'New room' });
  await act(async () => {
    oldReport.resolve({ metrics: [metric('Old room', 85)] });
    oldOptions.resolve({ items: [{ id: 'old', name: 'Old option' }], page: { totalPages: 1 } });
  });
  expect(screen.queryByRole('cell', { name: 'New room' })).toBeTruthy();
  expect(screen.queryByText('Old option', { selector: 'option' })).toBeNull();
});

it.each([0, 33.33, 33.34])('compares the unrounded ratio against the configured %s percent', async threshold => {
  api.getUtilization.mockResolvedValue({ metrics: [metric('Study room', threshold)] });
  render(<Analytics />);
  const row = await screen.findByRole('row', { name: /Study room/ });
  expect(within(row).getAllByRole('cell').at(-1)?.textContent).toBe(threshold + '%');
  expect(within(row).getByText('33.33%', { selector: 'span' }).classList.contains('text-[#E8622A]'))
    .toBe(threshold < 100 / 3);
});

it('includes later pages of scoped alerts and resources', async () => {
  const page = { totalPages: 2 };
  api.listResources.mockResolvedValueOnce({ items: [{ id: 'r1', name: 'First' }], page })
    .mockResolvedValueOnce({ items: [{ id: 'r2', name: 'Second' }], page });
  api.getAlerts.mockResolvedValueOnce({ items: [{ id: 'a1', status: 'RESOLVED', resource: { name: 'A' } }], page })
    .mockResolvedValueOnce({ items: [{ id: 'a2', status: 'ACKNOWLEDGED', resource: { name: 'B' } }], page });
  render(<Analytics />);
  await screen.findByText('RESOLVED');
  expect(screen.queryByText('ACKNOWLEDGED')).toBeTruthy();
  expect(screen.getByText('Second', { selector: 'option' })).toBeTruthy();
  expect(api.getAlerts).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
});

it('counts acknowledged alerts as active until resolved', async () => {
  api.getAlerts.mockResolvedValue({ page: { totalPages: 1 }, items: ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'].map(status => ({
    id: status, status, resource: { name: 'Room' },
  })) });
  render(<Analytics />);
  await screen.findByText('ACKNOWLEDGED');
  const number = screen.getByText('Active capacity alerts').nextElementSibling?.firstElementChild;
  expect(number?.querySelector('.sr-only')?.textContent).toBe('2');
});

it('renders charts while alerts are pending and keeps them if loading alerts fails', async () => {
  const alerts = Promise.withResolvers<unknown>();
  api.getAlerts.mockReturnValueOnce(alerts.promise);
  api.getUtilization.mockResolvedValue({ metrics: [metric('Atlas', 85)] });
  api.getBookingTrends.mockResolvedValue({ points: [
    { date: '2026-12-14', confirmedCount: 4, completedCount: 2, cancelledCount: 3 },
  ] });
  render(<Analytics />);

  const status = within(screen.getByRole('heading', { name: 'Booking status' }).closest('.analytics-chart') as HTMLElement);
  expect(await status.findByText('9')).toBeTruthy();
  expect(screen.getByRole('cell', { name: 'Atlas' })).toBeTruthy();

  await act(async () => { alerts.reject(new Error('Unauthorized')); });
  const capacity = within(screen.getByRole('heading', { name: 'Capacity alerts' }).closest('.analytics-chart') as HTMLElement);
  expect(capacity.getByRole('alert').textContent).toContain('Could not load capacity alerts');
  expect(status.getByText('9')).toBeTruthy();
  expect(screen.queryByText('No capacity alerts recorded for this scope.')).toBeNull();
});

it('explains a zero-booking period while keeping the chart and daily values visible', async () => {
  api.getBookingTrends.mockResolvedValue({ points: [
    { date: '2026-12-14', confirmedCount: 0, completedCount: 0, cancelledCount: 0 },
    { date: '2026-12-15', confirmedCount: 0, completedCount: 0, cancelledCount: 0 },
  ] });
  render(<Analytics />);

  const trends = within(screen.getByRole('heading', { name: 'Booking trends' }).closest('.analytics-chart') as HTMLElement);
  expect(await trends.findByText('No bookings started in this period.')).toBeTruthy();
  expect(trends.getByText('Daily values')).toBeTruthy();
  expect(trends.getByText('Confirmed + completed')).toBeTruthy();
});

it('shows older bookings in the 90-day period and exports the same date range', async () => {
  api.getBookingTrends.mockImplementation(({ from, to }) => Promise.resolve({ points:
    from === dateAfter(to, -90)
      ? [{ date: from, confirmedCount: 6, completedCount: 0, cancelledCount: 0 }] : [],
  }));
  api.exportUtilizationCsv.mockRejectedValueOnce(new Error('Export unavailable'));
  const user = userEvent.setup();
  render(<Analytics />);

  await user.click(screen.getByRole('button', { name: 'Last 90 days' }));
  const status = within(screen.getByRole('heading', { name: 'Booking status' }).closest('.analytics-chart') as HTMLElement);
  expect((await status.findAllByText('6')).length).toBeGreaterThan(0);
  const query = api.getBookingTrends.mock.calls.at(-1)?.[0];
  expect(query.from).toBe(dateAfter(query.to, -90));
  expect(api.getUtilization).toHaveBeenLastCalledWith(query);

  await user.click(screen.getByRole('button', { name: 'Export CSV' }));
  expect(api.exportUtilizationCsv).toHaveBeenLastCalledWith(query);
  expect((await screen.findByRole('alert')).textContent).toBe('Export unavailable');
});

it('reserves the KPI layout until all report data is available', async () => {
  const report = Promise.withResolvers<unknown>();
  api.getUtilization.mockReturnValueOnce(report.promise);
  render(<Analytics />);
  expect(screen.getByRole('status').textContent).toBe('Loading analytics');
  expect(screen.queryByText('Overall booked ratio')).toBeNull();
  await act(async () => { report.resolve({ metrics: [metric('Study room', 85)] }); });
  expect(screen.getByText('Overall booked ratio')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
});

it('pairs trends with status and keeps the detailed report and alerts below the figures', async () => {
  render(<Analytics />);
  expect(screen.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent?.trim())).toEqual([
    'Booking trends', 'Booking status', 'Most booked spaces', 'Bookings by weekday', 'Utilization by resource', 'Capacity alerts',
  ]);
  expect(screen.getByRole('button', { name: 'Last 7 days' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByText('Admin · Cross-System')).toBeNull();
  await screen.findByText('Overall booked ratio');
});

it('uses actual status and weekday counts and ranks eligible resources without counting unconfigured resources', async () => {
  api.getBookingTrends.mockResolvedValue({ points: [
    { date: '2026-12-14', confirmedCount: 4, completedCount: 2, cancelledCount: 3 },
    { date: '2026-12-15', confirmedCount: 2, completedCount: 1, cancelledCount: 0 },
  ] });
  api.getUtilization.mockResolvedValue({ metrics: [
    { ...metric('Atlas', 85), utilizationPercent: 24 },
    { ...metric('Cedar', 85), utilizationPercent: 60 },
    { ...metric('Closed room', 85), utilizationPercent: null },
  ] });
  const user = userEvent.setup();
  render(<Analytics />);
  const card = (name: string) => within(screen.getByRole('heading', { name }).closest('.analytics-chart') as HTMLElement);
  await card('Booking status').findByText('12');
  expect(card('Booking status').getAllByRole('listitem').map(row => row.textContent)).toEqual(['Confirmed6', 'Completed3', 'Cancelled3']);
  expect(card('Bookings by weekday').getAllByRole('listitem').slice(0, 3).map(row => row.textContent)).toEqual(['Mon6', 'Tue3', 'Wed0']);
  expect(card('Most booked spaces').getAllByRole('listitem').map(row => row.textContent)).toEqual(['Cedar60%', 'Atlas24%']);
  await user.click(card('Booking trends').getByText('Daily values'));
  expect(card('Booking trends').getByRole('row', { name: '14 Dec 4 2 3' })).toBeTruthy();

  const monthly = screen.getByRole('button', { name: 'Last 30 days' });
  monthly.focus();
  await user.keyboard('{Enter}');
  expect(monthly.getAttribute('aria-pressed')).toBe('true');
  await waitFor(() => {
    const params = api.getBookingTrends.mock.calls.at(-1)?.[0];
    expect(params.from).toBe(dateAfter(params.to, -30));
  });
});
