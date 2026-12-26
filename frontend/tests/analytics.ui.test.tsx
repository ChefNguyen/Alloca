import React from 'react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Analytics } from '../src/pages/Analytics';
import { analyticsCache } from '../src/lib/analyticsCache';
import { dateAfter } from '../src/lib/bookingTime';
import { setWorkspaceMotionPreference } from '../src/lib/workspaceMotionPreference';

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
  analyticsCache.invalidate();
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

it('reserves equal space for short and decimal rates before the utilization bars', async () => {
  const rates = [8.57, 16.43, 80, 100];
  api.getUtilization.mockResolvedValue({ metrics: rates.map(rate => ({
    ...metric('Room ' + rate, 70), utilizationPercent: rate,
  })) });
  render(<Analytics />);
  for (const rate of rates) {
    const label = await screen.findByText(rate + '%', { selector: 'td span' });
    expect(label.classList.contains('w-14')).toBe(true);
    expect(label.classList.contains('text-right')).toBe(true);
    expect(label.classList.contains('shrink-0')).toBe(true);
    expect(label.nextElementSibling?.classList.contains('shrink-0')).toBe(true);
    expect(label.nextElementSibling?.firstElementChild?.getAttribute('style')).toContain(rate + '%');
  }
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
  const weekday = within(screen.getByRole('figure', { name: 'Booking counts by weekday' }));
  expect(weekday.getAllByText('0', { selector: 'strong' })).toHaveLength(7);
  expect(weekday.getAllByRole('listitem')).toHaveLength(7);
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
    'Booking trends', 'Booking status', 'Bookings by weekday', 'Most booked spaces', 'Utilization by resource', 'Capacity alerts',
  ]);
  expect(screen.getByRole('button', { name: 'Last 7 days' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByText('Admin · Cross-System')).toBeNull();
  await screen.findByText('Overall booked ratio');
  expect(screen.getByText('No daily booking data for this period.')).toBeTruthy();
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
  expect(card('Booking status').getAllByRole('listitem').map(row => row.textContent)).toEqual(['Confirmed50%', 'Completed25%', 'Cancelled25%']);
  expect(card('Booking status').getByRole('button', { name: 'Confirmed, 6' })).toBeTruthy();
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

it('stacks confirmed and completed bookings on a shared weekday scale', async () => {
  api.getBookingTrends.mockResolvedValue({ points: [
    { date: '2026-12-14', confirmedCount: 3, completedCount: 1, cancelledCount: 10 },
    { date: '2026-12-15', confirmedCount: 0, completedCount: 2, cancelledCount: 0 },
    { date: '2026-12-21', confirmedCount: 3, completedCount: 1, cancelledCount: 0 },
  ] });
  render(<Analytics />);

  const chart = within(await screen.findByRole('figure', { name: 'Booking counts by weekday', busy: false }));
  const columns = chart.getAllByRole('listitem');
  expect(columns.map(column => column.querySelector('.analytics-weekday-label')?.textContent))
    .toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  const [monday, tuesday, wednesday] = columns;
  expect(within(monday).getByText('8', { selector: 'strong' })).toBeTruthy();
  expect(within(monday).getByText(/6 confirmed, 2 completed/)).toBeTruthy();
  expect(Array.from(monday.querySelectorAll<HTMLElement>('.analytics-weekday-segment')).map(segment => segment.style.height))
    .toEqual(['75%', '25%']);
  expect(tuesday.querySelector<HTMLElement>('.analytics-weekday-stack')?.style.height).toBe('25%');
  expect(within(wednesday).getByText('0', { selector: 'strong' })).toBeTruthy();
  expect(wednesday.querySelector('.analytics-weekday-segment')).toBeNull();
});

const interactivePoints = [
  { date: '2026-12-14', confirmedCount: 4, completedCount: 2, cancelledCount: 2 },
  { date: '2026-12-15', confirmedCount: 0, completedCount: 2, cancelledCount: 0 },
];

it('keeps the Trends crosshair cursor inside the workspace', async () => {
  api.getBookingTrends.mockResolvedValue({ points: interactivePoints });
  const style = document.createElement('style');
  style.textContent = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/components/layout/workspace.css'), 'utf8');
  document.head.append(style);
  try {
    render(<div className="workspace"><Analytics /></div>);
    const plot = await screen.findByRole('button', { name: 'Explore booking dates' });
    expect(getComputedStyle(plot).cursor).toBe('crosshair');
  } finally {
    style.remove();
  }
});

it('previews trend dates by pointer and supports keyboard navigation, pinning and Escape', async () => {
  api.getBookingTrends.mockResolvedValue({ points: interactivePoints });
  const user = userEvent.setup();
  render(<Analytics />);
  const plot = await screen.findByRole('button', { name: 'Explore booking dates' });
  vi.spyOn(plot, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 0, 200, 100));

  fireEvent.pointerMove(plot, { clientX: 210, pointerType: 'mouse' });
  const panel = screen.getByRole('tooltip');
  expect(within(panel).getByText('15 Dec')).toBeTruthy();
  expect(Array.from(panel.querySelectorAll('dt')).map(row => row.textContent)).toEqual(['Confirmed', 'Completed', 'Cancelled']);
  expect(panel.style.bottom).toContain('var(--an-plot-height) * 0.75');
  const detailLane = panel.closest('.analytics-chart-tooltip-lane');
  expect(detailLane).toBe(plot.parentElement?.previousElementSibling?.previousElementSibling);
  fireEvent.pointerMove(plot, { clientX: 10, pointerType: 'mouse' });
  expect(screen.getByRole('tooltip')).toBe(panel);
  expect(within(panel).getByText('14 Dec')).toBeTruthy();
  expect(panel.style.bottom).toContain('var(--an-plot-height) * 0.25');
  const series = plot.parentElement?.querySelector('.analytics-trend-series');
  expect(series?.getAttribute('data-muted')).toBe('true');
  fireEvent.pointerLeave(plot);
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(series?.getAttribute('data-muted')).toBe('false');

  act(() => plot.focus());
  expect(within(screen.getByRole('tooltip')).getByText('14 Dec')).toBeTruthy();
  expect(screen.getByRole('tooltip').closest('.analytics-chart-tooltip-lane')).toBe(detailLane);
  await user.keyboard('{ArrowRight}{Enter}');
  expect(within(screen.getByRole('tooltip')).getByText('15 Dec')).toBeTruthy();
  expect(plot.getAttribute('aria-pressed')).toBe('true');
  await user.keyboard('{Home}');
  expect(within(screen.getByRole('tooltip')).getByText('14 Dec')).toBeTruthy();
  act(() => plot.blur());
  expect(within(screen.getByRole('tooltip')).getByText('15 Dec')).toBeTruthy();
  act(() => plot.focus());
  await user.keyboard('{Escape}');
  expect(plot.getAttribute('aria-pressed')).toBe('false');
  expect(screen.queryByRole('tooltip')).toBeNull();
});

it('highlights status segments by pointer and lets users pin a status from the keyboard', async () => {
  api.getBookingTrends.mockResolvedValue({ points: interactivePoints });
  const user = userEvent.setup();
  render(<Analytics />);
  const chart = await screen.findByRole('figure', { name: 'Booking status breakdown' });
  const ring = chart.querySelector('.analytics-donut') as HTMLElement;
  vi.spyOn(ring, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
  const status = within(chart);
  const getSlices = () => Array.from(ring.querySelectorAll<SVGCircleElement>('.analytics-donut-ring circle'));
  expect(getSlices()).toHaveLength(3);
  const originalStroke = Number(getSlices()[0].getAttribute('stroke-width'));

  fireEvent.pointerMove(ring, { clientX: 50, clientY: 10, pointerType: 'mouse' });
  expect(status.getByText('4', { selector: '.analytics-donut-count' })).toBeTruthy();
  const slices = getSlices();
  expect(slices[0].getAttribute('data-active')).toBe('true');
  expect(Number(slices[0].getAttribute('stroke-width'))).toBe(originalStroke);
  await waitFor(() => expect(slices[0].parentElement?.style.transform).toMatch(/scale\(/));
  expect(slices[0].parentElement?.style.transform).not.toMatch(/translate[XY]/);
  expect(slices[1].parentElement?.style.transform ?? '').not.toMatch(/scale\(1\.0|translate[XY]/);
  expect(ring.querySelector('use')).toBeNull();
  expect(slices[1].getAttribute('data-muted')).toBe('true');
  fireEvent.pointerMove(ring, { clientX: 92, clientY: 42, pointerType: 'mouse' });
  expect(slices[0].getAttribute('data-active')).toBe('true');
  fireEvent.pointerMove(ring, { clientX: 50, clientY: 50, pointerType: 'mouse' });
  expect(status.getByText('Bookings')).toBeTruthy();
  expect(getSlices().every(slice => slice.getAttribute('data-muted') === 'false')).toBe(true);
  expect(Number(getSlices()[0].getAttribute('stroke-width'))).toBe(originalStroke);
  await waitFor(() => expect(getSlices()[0].parentElement?.style.transform ?? '').not.toMatch(/scale\(1\.0|translate[XY]/));

  fireEvent.click(ring, { clientX: 10, clientY: 50, detail: 1 });
  const completed = status.getByRole('button', { name: 'Completed, 4' });
  expect(completed.getAttribute('aria-pressed')).toBe('true');
  await user.keyboard('{Escape}');
  expect(completed.getAttribute('aria-pressed')).toBe('false');

  const cancelled = status.getByRole('button', { name: 'Cancelled, 2' });
  act(() => cancelled.focus());
  expect(status.getByText('2', { selector: '.analytics-donut-count' })).toBeTruthy();
  await user.keyboard('{Enter}');
  act(() => cancelled.blur());
  expect(cancelled.getAttribute('aria-pressed')).toBe('true');
  expect(status.getByText('2', { selector: '.analytics-donut-count' })).toBeTruthy();
  await user.click(cancelled);
  expect(status.getByText('Bookings')).toBeTruthy();
});

it('reseats a small slice smoothly when hover moves directly to a dominant slice', async () => {
  api.getBookingTrends.mockResolvedValue({ points: [
    { date: '2026-12-14', confirmedCount: 0, completedCount: 523, cancelledCount: 45 },
  ] });
  render(<Analytics />);
  const chart = await screen.findByRole('figure', { name: 'Booking status breakdown' });
  const status = within(chart);
  const getSlices = () => Array.from(chart.querySelectorAll<SVGCircleElement>('.analytics-donut-segment'));
  const cancelled = status.getByRole('button', { name: 'Cancelled, 45' });
  const completed = status.getByRole('button', { name: 'Completed, 523' });

  fireEvent.pointerEnter(cancelled, { pointerType: 'mouse' });
  await waitFor(() => expect(getSlices()[1].parentElement?.style.transform).toMatch(/scale\(/));
  expect(getSlices()[1].parentElement?.style.transform).not.toMatch(/translate[XY]/);
  fireEvent.pointerEnter(completed, { pointerType: 'mouse' });
  expect(status.getByText('523', { selector: '.analytics-donut-count' })).toBeTruthy();
  expect(within(completed).getByText('92.1%')).toBeTruthy();
  expect(getSlices()[1].getAttribute('data-muted')).toBe('true');
  await waitFor(() => expect(getSlices()[1].parentElement?.style.transform ?? '').not.toMatch(/scale\(1\.0|translate[XY]/));
  await waitFor(() => expect(getSlices()[0].parentElement?.style.transform).toMatch(/scale\(/));
  expect(getSlices()[0].parentElement?.style.transform).not.toMatch(/translate/);
  expect(getSlices()[0].parentElement?.style.transformBox).toBe('view-box');
  const ring = chart.querySelector<HTMLElement>('.analytics-donut')!;
  vi.spyOn(ring, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
  fireEvent.pointerMove(ring, { clientX: 50, clientY: 94, pointerType: 'mouse' });
  expect(getSlices()[0].getAttribute('data-active')).toBe('true');
});

it('keeps the donut readout typography and row heights fixed across hover states', async () => {
  api.getBookingTrends.mockResolvedValue({ points: [
    { date: '2026-12-14', confirmedCount: 0, completedCount: 523, cancelledCount: 45 },
  ] });
  const style = document.createElement('style');
  style.textContent = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/components/layout/workspace.css'), 'utf8');
  document.head.append(style);
  try {
    render(<Analytics />);
    const chart = await screen.findByRole('figure', { name: 'Booking status breakdown' });
    const status = within(chart);
    const readout = status.getByText('568').closest('[aria-live]');
    const rows = () => chart.querySelector<HTMLElement>('.analytics-donut-readout-content')!;
    const rowHeights = getComputedStyle(rows()).gridTemplateRows;
    const countSize = getComputedStyle(status.getByText('568')).fontSize;
    expect(rowHeights).toBe('26px 14px');
    expect(countSize).toBe('24px');

    for (const [label, count] of [['Completed', '523'], ['Cancelled', '45']]) {
      fireEvent.pointerEnter(status.getByRole('button', { name: `${label}, ${count}` }), { pointerType: 'mouse' });
      const value = status.getByText(count);
      expect(value.closest('[aria-live]')).toBe(readout);
      expect(rows().textContent).not.toContain('%');
      expect(getComputedStyle(value).fontSize).toBe(countSize);
      expect(getComputedStyle(rows()).gridTemplateRows).toBe(rowHeights);
      expect(rows().style.transform).not.toMatch(/scale|translate/);
    }
  } finally {
    style.remove();
  }
});

it('keeps chart details and highlights available without moving chart marks in reduced motion', async () => {
  setWorkspaceMotionPreference(true);
  try {
    api.getBookingTrends.mockResolvedValue({ points: interactivePoints });
    render(<Analytics />);
    const chart = await screen.findByRole('figure', { name: 'Booking status breakdown' });
    const confirmed = within(chart).getByRole('button', { name: 'Confirmed, 4' });
    const slice = chart.querySelector<SVGCircleElement>('.analytics-donut-segment');
    act(() => confirmed.focus());
    expect(within(chart).getByText('4', { selector: '.analytics-donut-count' })).toBeTruthy();
    expect(slice?.getAttribute('data-active')).toBe('true');
    expect(slice?.parentElement?.style.transform ?? '').not.toMatch(/translate[XY]/);

    const plot = screen.getByRole('button', { name: 'Explore booking dates' });
    act(() => plot.focus());
    expect(screen.getByRole('tooltip')).toBeTruthy();
    expect(plot.closest('figure')?.getAttribute('data-reduced-motion')).toBe('true');
  } finally {
    act(() => setWorkspaceMotionPreference(false));
  }
});

it('previews weekday totals, pins a tapped column and resets when the report changes', async () => {
  api.getBookingTrends.mockResolvedValueOnce({ points: interactivePoints })
    .mockResolvedValue({ points: [{ ...interactivePoints[0], confirmedCount: 10 }] });
  const user = userEvent.setup();
  render(<Analytics />);
  const weekday = within(await screen.findByRole('figure', { name: 'Booking counts by weekday', busy: false }));
  const monday = weekday.getByRole('button', { name: /^Mon/ });
  const wednesday = weekday.getByRole('button', { name: /^Wed/ });
  await user.hover(wednesday);
  expect(within(weekday.getByRole('tooltip')).getByText('Wed')).toBeTruthy();
  expect(weekday.getByRole('tooltip').style.bottom).toContain('var(--an-plot-height) * 1');
  const detailLane = weekday.getByRole('tooltip').closest('.analytics-chart-tooltip-lane');
  expect(detailLane).toBe(wednesday.closest('.analytics-weekday-columns')?.previousElementSibling?.previousElementSibling);
  expect(within(weekday.getByRole('tooltip')).getByText('Total').nextElementSibling?.textContent).toBe('0');
  expect(monday.getAttribute('data-muted')).toBe('true');
  expect(wednesday.getAttribute('data-muted')).toBe('false');
  await user.unhover(wednesday);
  expect(weekday.queryByRole('tooltip')).toBeNull();
  expect(monday.getAttribute('data-muted')).toBe('false');

  await user.pointer([{ keys: '[TouchA]', target: monday }]);
  expect(monday.getAttribute('aria-pressed')).toBe('true');
  expect(within(weekday.getByRole('tooltip')).getByText('Mon')).toBeTruthy();
  expect(weekday.getByRole('tooltip').style.bottom).toContain('var(--an-plot-height) * 0.25');
  expect(within(weekday.getByRole('tooltip')).getByText('Total').nextElementSibling?.textContent).toBe('6');
  expect(wednesday.getAttribute('data-muted')).toBe('true');
  await user.click(screen.getByRole('button', { name: 'Last 30 days' }));
  await weekday.findByRole('button', { name: /Mon.*12/ });
  expect(weekday.queryByRole('tooltip')).toBeNull();
  expect(weekday.getByRole('button', { name: /^Mon/ }).getAttribute('aria-pressed')).toBe('false');
});

it('serves cached reports immediately on revisit and avoids refetching alerts across period switches', async () => {
  api.getUtilization.mockResolvedValue({ metrics: [metric('Atlas Room', 80)] });
  api.getBookingTrends.mockResolvedValue({ points: [{ date: '2026-12-14', confirmedCount: 3, completedCount: 1, cancelledCount: 0 }] });
  api.getAlerts.mockResolvedValue({ items: [{ id: 'a1', status: 'OPEN', resource: { name: 'Atlas Room' } }], page: { totalPages: 1 } });

  const user = userEvent.setup();
  const { unmount } = render(<Analytics />);
  expect(await screen.findByRole('cell', { name: 'Atlas Room' })).toBeTruthy();
  expect(api.getAlerts).toHaveBeenCalledTimes(1);

  await user.click(screen.getByRole('button', { name: 'Last 30 days' }));
  await waitFor(() => expect(api.getUtilization).toHaveBeenCalledTimes(2));
  expect(api.getAlerts).toHaveBeenCalledTimes(1);

  unmount();
  render(<Analytics />);
  expect(screen.getByRole('cell', { name: 'Atlas Room' })).toBeTruthy();
  expect(api.getUtilization).toHaveBeenCalledTimes(2);
});
