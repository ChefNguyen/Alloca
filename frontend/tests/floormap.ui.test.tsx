import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { FloorMapEditorModal } from '../src/components/admin/FloorMapEditorModal';
import { FindResource } from '../src/pages/FindResource';
import { FloorMapViewer } from '../src/components/map/FloorMapViewer';
import { businessDate, dateAfter } from '../src/lib/bookingTime';
import * as resourceApi from '../src/services/resourceApi';
import * as bookingApi from '../src/services/bookingApi';
import type { Resource, Zone } from '../src/types/api';

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', username: 'alice', fullName: 'Alice', role: 'EMPLOYEE', department: null },
  }),
}));

vi.mock('../src/services/resourceApi', () => ({
  listZones: vi.fn(),
  listResources: vi.fn(),
  updateResource: vi.fn(),
  getZoneMapDailyAvailability: vi.fn(),
  checkZoneMapIntervalAvailability: vi.fn(),
}));

vi.mock('../src/services/bookingApi', () => ({
  getAvailability: vi.fn(),
  createBooking: vi.fn(),
  searchBookingResources: vi.fn(),
  searchBookingOwners: vi.fn(),
}));

const zone: Zone = {
  id: 'z1',
  name: 'West Wing',
  floor: 'Level 3',
  building: 'Tower A',
  floorMapUrl: '/api/v1/zones/z1/floor-map/image/map.png',
  floorMapWidth: 1000,
  floorMapHeight: 600,
};

const roomGreen: Resource = {
  id: 'r-green',
  name: 'Room Green',
  type: 'ROOM',
  capacity: 8,
  status: 'AVAILABLE',
  description: 'Open boardroom',
  zone,
  department: null,
  utilizationThreshold: 85,
  mapPosition: { x: 50, y: 60, width: 140, height: 90 },
};

const roomBooked: Resource = {
  id: 'r-red',
  name: 'Room Booked',
  type: 'ROOM',
  capacity: 4,
  status: 'AVAILABLE',
  description: 'Small pod',
  zone,
  department: null,
  utilizationThreshold: 85,
  mapPosition: { x: 250, y: 60, width: 120, height: 90 },
};

const roomSuspended: Resource = {
  id: 'r-gray',
  name: 'Room Suspended',
  type: 'DESK',
  capacity: 1,
  status: 'SUSPENDED',
  description: 'Under repair',
  zone,
  department: null,
  utilizationThreshold: 85,
  mapPosition: { x: 420, y: 60, width: 100, height: 80 },
};

const tomorrow = dateAfter(businessDate(), 1);
const slotIso = (hhmm: string) => new Date(`${tomorrow}T${hhmm}:00+07:00`).toISOString();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resourceApi.listZones).mockResolvedValue([zone]);
  vi.mocked(resourceApi.listResources).mockResolvedValue({
    items: [roomGreen, roomBooked, roomSuspended],
    page: { number: 0, size: 100, totalElements: 3, totalPages: 1, first: true, last: true },
  });
  vi.mocked(resourceApi.getZoneMapDailyAvailability).mockResolvedValue({
    zoneId: 'z1',
    date: tomorrow,
    timezone: 'Asia/Ho_Chi_Minh',
    markers: [
      { resourceId: 'r-green', status: 'AVAILABLE', mapPosition: roomGreen.mapPosition!, availability: 'AVAILABLE' },
      { resourceId: 'r-red', status: 'AVAILABLE', mapPosition: roomBooked.mapPosition!, availability: 'UNAVAILABLE' },
      {
        resourceId: 'r-gray',
        status: 'SUSPENDED',
        mapPosition: roomSuspended.mapPosition!,
        availability: 'UNAVAILABLE_SUSPENDED',
      },
    ],
  });
  vi.mocked(resourceApi.checkZoneMapIntervalAvailability).mockResolvedValue({
    zoneId: 'z1',
    timezone: 'Asia/Ho_Chi_Minh',
    startTime: slotIso('09:00'),
    endTime: slotIso('10:00'),
    markers: [
      { resourceId: 'r-green', status: 'AVAILABLE', mapPosition: roomGreen.mapPosition!, available: true },
      { resourceId: 'r-red', status: 'AVAILABLE', mapPosition: roomBooked.mapPosition!, available: false },
      { resourceId: 'r-gray', status: 'SUSPENDED', mapPosition: roomSuspended.mapPosition!, available: false },
    ],
  });
  vi.mocked(bookingApi.getAvailability).mockResolvedValue({
    resourceId: 'r-green',
    date: tomorrow,
    timezone: 'Asia/Ho_Chi_Minh',
    resourceStatus: 'AVAILABLE',
    operatingWindows: [],
    availableSlots: [
      { startTime: slotIso('09:00'), endTime: slotIso('09:30') },
      { startTime: slotIso('09:30'), endTime: slotIso('10:00') },
    ],
  });
});

afterEach(cleanup);

describe('FloorMapEditorModal', () => {
  it('keeps floor plan text visible while identifying and selecting mapped resources', async () => {
    const onUpdated = vi.fn();
    vi.mocked(resourceApi.updateResource).mockResolvedValue(roomBooked);
    render(
      <FloorMapEditorModal
        zone={zone}
        resources={[roomGreen, roomBooked]}
        onClose={vi.fn()}
        onUpdated={onUpdated}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Map resources on West Wing' });
    const map = dialog.querySelector('svg[viewBox="0 0 1000 600"]')!;
    expect(map.querySelector('text')).toBeNull();
    expect(Array.from(map.querySelectorAll('title'), (title) => title.textContent)).toEqual([
      roomBooked.name, roomGreen.name,
    ]);
    expect(screen.getByRole('button', { name: /Room Booked.*Mapped/, pressed: false })).toBeTruthy();

    const otherMarker = map.querySelector(`rect[x="${roomBooked.mapPosition!.x}"]`)!;
    fireEvent.pointerDown(otherMarker);
    expect(screen.getByRole('button', { name: /Room Booked.*Mapped/, pressed: true })).toBeTruthy();
    expect((screen.getByRole('spinbutton', { name: 'Position X' }) as HTMLInputElement).valueAsNumber)
      .toBe(roomBooked.mapPosition!.x);
    expect(map.querySelector('rect[stroke-dasharray]')?.getAttribute('x')).toBe(String(roomBooked.mapPosition!.x));

    await userEvent.click(screen.getByRole('button', { name: 'Save Position' }));
    expect(resourceApi.updateResource).toHaveBeenCalledWith(roomBooked.id, { mapPosition: roomBooked.mapPosition });
    expect(onUpdated).toHaveBeenCalledWith(roomBooked);
  });
});

describe('FloorMapViewer SVG & Interaction (ALC-56, ALC-57)', () => {
  it('renders color-coded SVG markers with non-color labels and opens booking only for available markers', async () => {
    const onSelect = vi.fn();
    const onBook = vi.fn();

    render(
      <FloorMapViewer
        zone={zone}
        resources={[roomGreen, roomBooked, roomSuspended]}
        mode="day"
        dailyAvailability={{
          zoneId: 'z1',
          date: tomorrow,
          timezone: 'Asia/Ho_Chi_Minh',
          markers: [
            { resourceId: 'r-green', status: 'AVAILABLE', mapPosition: roomGreen.mapPosition!, availability: 'AVAILABLE' },
            { resourceId: 'r-red', status: 'AVAILABLE', mapPosition: roomBooked.mapPosition!, availability: 'UNAVAILABLE' },
            {
              resourceId: 'r-gray',
              status: 'SUSPENDED',
              mapPosition: roomSuspended.mapPosition!,
              availability: 'UNAVAILABLE_SUSPENDED',
            },
          ],
        }}
        intervalAvailability={null}
        selectedResourceId=""
        zoomLevel={1}
        loading={false}
        error={null}
        onSelectMarker={onSelect}
        onBookMarker={onBook}
        onSwitchToList={vi.fn()}
      />,
    );

    const greenBtn = screen.getByRole('button', { name: 'Room Green — Available' });
    const redBtn = screen.getByRole('button', { name: 'Room Booked — Unavailable' });
    const grayBtn = screen.getByRole('button', { name: 'Room Suspended — Suspended' });

    expect(greenBtn.querySelector('rect')?.getAttribute('fill')).toBe('#4CAF7D');
    expect(redBtn.querySelector('rect')?.getAttribute('fill')).toBe('#E05252');
    expect(grayBtn.querySelector('rect')?.getAttribute('fill')).toBe('#8A8070');

    await userEvent.click(redBtn);
    expect(onSelect).toHaveBeenCalledWith(roomBooked);
    expect(onBook).not.toHaveBeenCalled();

    await userEvent.click(grayBtn);
    expect(onSelect).toHaveBeenCalledWith(roomSuspended);
    expect(onBook).not.toHaveBeenCalled();

    await userEvent.click(greenBtn);
    expect(onBook).toHaveBeenCalledWith(roomGreen);
  });

  it('switches FindResource to Floor Map, evaluates Stage 2 interval, and prefills BookingModal on click', async () => {
    render(
      <MemoryRouter>
        <FindResource />
      </MemoryRouter>,
    );

    await userEvent.click(screen.getByRole('button', { name: '2D Floor Map' }));
    await screen.findByRole('button', { name: 'Room Green — Available' });

    fireEvent.change(screen.getByLabelText('Map date', { selector: 'input' }), { target: { value: tomorrow } });
    fireEvent.change(screen.getByLabelText('Map start time', { selector: 'select' }), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('Map end time', { selector: 'select' }), { target: { value: '10:00' } });

    await waitFor(() =>
      expect(resourceApi.checkZoneMapIntervalAvailability).toHaveBeenCalledWith(
        'z1',
        slotIso('09:00'),
        slotIso('10:00'),
      ),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Room Green — Available' }));

    const dialog = await screen.findByRole('dialog', { name: 'New reservation' });
    expect(dialog).toBeTruthy();
    expect((screen.getByLabelText('Resource', { selector: 'select' }) as HTMLSelectElement).value).toBe('r-green');
    expect((screen.getByLabelText('Date', { selector: 'input' }) as HTMLInputElement).value).toBe(tomorrow);
    await waitFor(() => {
      expect((screen.getByLabelText('Start time', { selector: 'select' }) as HTMLSelectElement).value).toBe(slotIso('09:00'));
      expect((screen.getByLabelText('End time', { selector: 'select' }) as HTMLSelectElement).value).toBe(slotIso('10:00'));
    });
  });
});
