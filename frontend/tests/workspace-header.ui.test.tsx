import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useOutletContext } from 'react-router-dom';
import { AppLayout, type WorkspaceContext } from '../src/components/layout/AppLayout';
import { Header } from '../src/components/layout/Header';
import { Sidebar } from '../src/components/layout/Sidebar';
import { resourceCache } from '../src/lib/resourceCache';
import type { Role } from '../src/types/api';

const auth = vi.hoisted(() => ({ role: 'EMPLOYEE' as Role, logout: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { fullName: 'Test User', email: 'test@example.test' }, role: auth.role, logout: auth.logout }),
}));
vi.mock('../src/components/layout/NotificationBell', () => ({
  NotificationBell: () => <button type="button">Notifications</button>,
}));

beforeEach(() => { auth.role = 'EMPLOYEE'; auth.logout.mockClear(); });
afterEach(cleanup);

describe('workspace chrome', () => {
  it('uses the same role-filtered destinations for the menu and page search', () => {
    render(<MemoryRouter><Sidebar /><Header /></MemoryRouter>);
    fireEvent.focus(screen.getByRole('combobox'));
    expect(screen.getAllByRole('option').map(option => option.textContent?.trim())).toEqual(
      within(screen.getByRole('navigation', { name: 'Main menu' })).getAllByRole('link')
        .map(link => link.getAttribute('aria-label')),
    );
    expect(screen.queryByRole('option', { name: 'Analytics' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Administration' })).toBeNull();
    expect(screen.queryByRole('option', { name: 'Floor map' })).toBeNull();
  });

  it('supports shortcut, arrow navigation, filtered results, Enter and Escape', async () => {
    auth.role = 'ADMIN';
    const navigate = vi.fn();
    const user = userEvent.setup();
    render(<Header onNavigate={navigate} />);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = screen.getByRole('combobox');
    expect(screen.queryByRole('option', { name: 'Overview' })).toBeNull();
    expect(document.activeElement).toBe(input);
    await user.keyboard('{ArrowDown}{Enter}');
    expect(navigate).toHaveBeenCalledWith('/my-calendar');
    await user.click(input);
    await user.type(input, 'analytics');
    expect(screen.getByRole('option', { name: 'Analytics' })).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(input);
    await user.click(input);
    expect(screen.getByRole('option', { name: 'Analytics' })).toBeTruthy();
  });

  it('opens and closes the Messages panel without a fake inbox', async () => {
    const user = userEvent.setup();
    render(<Header />);
    await user.click(screen.getByRole('button', { name: 'Messages' }));
    expect(screen.getByRole('dialog', { name: 'Messages' })).toBeTruthy();
    expect(screen.getByText('Direct messaging isn’t available yet.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Close messages' }));
    expect(screen.queryByRole('dialog', { name: 'Messages' })).toBeNull();
  });

  it('opens from the avatar with the keyboard and restores focus when dismissed', async () => {
    render(<MemoryRouter><Sidebar /></MemoryRouter>);
    const user = userEvent.setup();
    const avatar = screen.getByRole('button', { name: 'Account menu' });
    avatar.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByText('test@example.test')).toBeTruthy();
    expect(avatar.getAttribute('aria-expanded')).toBe('true');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(avatar);
    await user.keyboard('{Enter}');
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(auth.logout).toHaveBeenCalledOnce();
  });

  it.each([['/', 'Schedule'], ['/my-calendar', 'My calendar'], ['/my-bookings', 'My bookings'], ['/analytics', 'Analytics'], ['/administration', 'Administration']])(
    'renders %s in the shared title position separately from utility actions', (pathname, title) => {
    render(<Header pathname={pathname} />);
    const heading = screen.getByRole('heading', { level: 1, name: title });
    expect(heading.closest('.workspace-title')?.parentElement?.classList.contains('workspace-header')).toBe(true);
    expect(heading.closest('.workspace-header-actions')).toBeNull();
    const actions = screen.getByRole('combobox', { name: 'Jump to a page' }).closest('.workspace-header-actions');
    expect(actions?.contains(screen.getByRole('button', { name: 'Messages' }))).toBe(true);
    expect(actions?.contains(screen.getByRole('button', { name: 'Notifications' }))).toBe(true);
    expect(screen.queryByRole('button', { name: /reserve space|new reservation/i })).toBeNull();
  });

  it('renders a Refresh action in the header when enabled and invalidates resource cache on click', async () => {
    const user = userEvent.setup();
    const invalidateSpy = vi.spyOn(resourceCache, 'invalidate');
    const Probe = () => {
      const { refreshRevision } = useOutletContext<WorkspaceContext>();
      return <output data-testid="refresh-rev">{refreshRevision}</output>;
    };

    render(
      <MemoryRouter initialEntries={['/analytics']}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/analytics" element={<Probe />} />
            <Route path="/help" element={<Probe />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    const refreshBtn = screen.getByRole('button', { name: 'Refresh' });
    expect(screen.getByTestId('refresh-rev').textContent).toBe('0');

    await user.click(refreshBtn);
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('refresh-rev').textContent).toBe('1');
    invalidateSpy.mockRestore();
  });

  it.each(['/help', '/profile'])('omits the header Refresh action on %s', (path) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path={path} element={<p>Static screen</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
  });
});
