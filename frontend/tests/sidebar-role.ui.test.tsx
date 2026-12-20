import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from '../src/components/layout/Sidebar';

const state = vi.hoisted(() => ({ role: 'EMPLOYEE' }));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { fullName: 'Test User' }, role: state.role, logout: vi.fn() }),
}));

afterEach(cleanup);

describe('sidebar role visibility', () => {
  it('lifts the inactive icon on hover while keeping one active disk', async () => {
    state.role = 'EMPLOYEE';
    const { container } = render(<MemoryRouter><Sidebar /></MemoryRouter>);
    const inactive = screen.getByRole('link', { name: 'My calendar' });
    const icon = inactive.querySelector<HTMLElement>('.workspace-nav-icon');
    const user = userEvent.setup();
    await user.hover(inactive);
    await waitFor(() => expect(icon?.style.transform).toBe('translateY(-4px)'));
    expect(container.querySelectorAll('.workspace-nav-indicator')).toHaveLength(1);
    expect(container.querySelector('.workspace-nav-indicator')?.closest('a')?.getAttribute('aria-label')).toBe('Schedule');
    await user.unhover(inactive);
    await waitFor(() => expect(icon?.style.transform).toBe('none'));
  });

  it.each([
    ['EMPLOYEE', false, 'Settings', '/profile'],
    ['MANAGER', true, 'Settings', '/profile'],
    ['ADMIN', true, 'Administration', '/administration'],
  ])('%s sees the same Settings destination in the rail and avatar menu', async (role, analytics, label, path) => {
    state.role = role;
    render(<MemoryRouter initialEntries={[path]}><Sidebar /></MemoryRouter>);
    const rail = within(screen.getByRole('navigation', { name: 'Main menu' }));
    expect(Boolean(rail.queryByRole('link', { name: 'Analytics' }))).toBe(analytics);
    expect(rail.getByRole('link', { name: 'Bookings' })).toBeTruthy();
    expect(rail.getAllByRole('link').slice(-2).map(link => link.getAttribute('href'))).toEqual([path, '/help']);
    expect(rail.getByRole('link', { name: label }).getAttribute('aria-current')).toBe('page');
    expect(rail.getAllByRole('link', { current: 'page' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /expand|collapse sidebar/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    const accountMenu = within(screen.getByRole('menu'));
    expect(accountMenu.getByRole('menuitem', { name: label }).getAttribute('href')).toBe(path);
    expect(accountMenu.getByRole('menuitem', { name: 'Help center' }).getAttribute('href')).toBe('/help');
  });
});
