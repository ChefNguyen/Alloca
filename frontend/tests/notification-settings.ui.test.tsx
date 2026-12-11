import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Administration } from '../src/pages/Administration';
import { notificationApi } from '../src/services/notificationApi';

vi.mock('../src/services/notificationApi', () => ({ notificationApi: { getSettings: vi.fn(), updateSettings: vi.fn() } }));
vi.mock('../src/services/resourceApi', () => ({
  listResources: vi.fn().mockResolvedValue({ items: [], page: { totalElements: 0 } }),
  listZones: vi.fn().mockResolvedValue([]), listDepartments: vi.fn().mockResolvedValue([]),
  createDepartment: vi.fn(), createResource: vi.fn(), createZone: vi.fn(), deleteDepartment: vi.fn(),
  deleteResource: vi.fn(), deleteZone: vi.fn(), updateDepartment: vi.fn(), updateResource: vi.fn(),
  updateResourceStatus: vi.fn(), updateZone: vi.fn(),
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
