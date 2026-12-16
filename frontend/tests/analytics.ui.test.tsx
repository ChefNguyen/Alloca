import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Analytics } from '../src/pages/Analytics';

const api = vi.hoisted(() => ({
  getUtilization: vi.fn(), getBookingTrends: vi.fn(), getAlerts: vi.fn(),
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
  const department = await screen.findByRole('option', { name: 'Engineering' });
  fireEvent.change(department.parentElement!, { target: { value: 'd' } });
  await screen.findByRole('cell', { name: 'New room' });
  await act(async () => {
    oldReport.resolve({ metrics: [metric('Old room', 85)] });
    oldOptions.resolve({ items: [{ id: 'old', name: 'Old option' }], page: { totalPages: 1 } });
  });
  expect(screen.queryByRole('cell', { name: 'New room' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: 'Old option' })).toBeNull();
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
  expect(screen.getByRole('option', { name: 'Second' })).toBeTruthy();
  expect(api.getAlerts).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
});

it('counts acknowledged alerts as active until resolved', async () => {
  api.getAlerts.mockResolvedValue({ page: { totalPages: 1 }, items: ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'].map(status => ({
    id: status, status, resource: { name: 'Room' },
  })) });
  render(<Analytics />);
  await screen.findByText('ACKNOWLEDGED');
  expect(screen.getByText('Active Exceeded Alerts').nextElementSibling?.firstElementChild?.textContent).toBe('2');
});
