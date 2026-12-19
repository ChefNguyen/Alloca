import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Administration } from '../src/pages/Administration';
import { notificationApi } from '../src/services/notificationApi';
import { listResources, listZones, uploadZoneFloorMap } from '../src/services/resourceApi';

vi.mock('../src/services/notificationApi', () => ({ notificationApi: { getSettings: vi.fn(), updateSettings: vi.fn() } }));
vi.mock('../src/services/resourceApi', () => ({
  listResources: vi.fn().mockResolvedValue({ items: [], page: { totalElements: 0 } }),
  listZones: vi.fn().mockResolvedValue([]), listDepartments: vi.fn().mockResolvedValue([]),
  createDepartment: vi.fn(), createResource: vi.fn(), createZone: vi.fn(), deleteDepartment: vi.fn(),
  deleteResource: vi.fn(), deleteZone: vi.fn(), updateDepartment: vi.fn(), updateResource: vi.fn(),
  updateResourceStatus: vi.fn(), updateZone: vi.fn(),
  uploadZoneFloorMap: vi.fn(), deleteZoneFloorMap: vi.fn(),
}));
vi.mock('../src/services/userApi', () => ({ listUsers: vi.fn().mockResolvedValue({ items: [], page: { totalElements: 0 } }),
  createUser: vi.fn(), deactivateUser: vi.fn(), updateUser: vi.fn(), updateUserAccess: vi.fn() }));
beforeEach(() => { vi.resetAllMocks(); vi.mocked(notificationApi.getSettings).mockResolvedValue({ reminderMinutesBefore: 15 }); });
afterEach(cleanup);
it('loads and saves server settings, validates and reports errors', async () => {
  const user = userEvent.setup();
  render(<Administration />);
  await user.click(screen.getByRole('button', { name: /system settings/i }));
  const input = await screen.findByLabelText('Booking Reminder Lead Time (Minutes)') as HTMLInputElement;
  await screen.findByDisplayValue('15');
  fireEvent.change(input, { target: { value: '1441' } });
  await user.click(screen.getByRole('button', { name: 'Save Settings' }));
  expect((await screen.findByRole('alert')).textContent).toContain('1 to 1440');
  expect(notificationApi.updateSettings).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '30' } });
  vi.mocked(notificationApi.updateSettings).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ reminderMinutesBefore: 30 });
  await user.click(screen.getByRole('button', { name: 'Save Settings' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Something went wrong');
  expect(screen.queryByText('System settings saved successfully.')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Save Settings' }));
  expect(await screen.findByText('System settings saved successfully.')).toBeTruthy();
  expect(notificationApi.updateSettings).toHaveBeenLastCalledWith(30);
});

it('opens floor-map resources from all pages of the selected zone and rejects unsupported files', async () => {
  const zone = { id: 'studio', name: 'Studio Wing', building: 'Harbor Campus', floor: '2',
    floorMapUrl: '/studio.png', floorMapWidth: 960, floorMapHeight: 590 };
  const page = { number: 0, size: 100, totalElements: 1, totalPages: 1, first: true, last: true };
  vi.mocked(listZones).mockResolvedValue([zone]);
  vi.mocked(listResources).mockImplementation(async params => {
    if (params?.zoneId !== zone.id) return { items: [], page };
    return {
      items: params.page === 1 ? [{
        id: 'on-later-page', name: 'Later page room', type: 'ROOM', capacity: 6, status: 'AVAILABLE',
        zone, mapPosition: null,
      }] : [],
      page: { ...page, totalPages: 2 },
    };
  });
  const user = userEvent.setup();
  render(<Administration />);
  await user.click(screen.getByRole('button', { name: 'Zones & Floor Maps' }));
  await screen.findByRole('link', { name: /Open floor map for Studio Wing/ });
  await user.click(screen.getByRole('button', { name: 'Replace map' }));
  fireEvent.change(screen.getByLabelText('Upload floor map image'), {
    target: { files: [new File(['map'], 'map.svg', { type: 'image/svg+xml' })] },
  });
  expect((await screen.findByRole('alert')).textContent).toContain('Choose a PNG or JPEG floor map.');
  expect(uploadZoneFloorMap).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Map resources' }));
  expect(await screen.findByText('Later page room', { selector: 'div' })).toBeTruthy();
  expect(listResources).toHaveBeenCalledWith(expect.objectContaining({ zoneId: zone.id, page: 1 }));
});
