import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from '../src/components/layout/Sidebar';

const state = vi.hoisted(() => ({ role: 'EMPLOYEE', isExpanded: true }));
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { fullName: 'Test User' }, role: state.role, logout: vi.fn() }),
}));
vi.mock('../src/context/SidebarContext', () => ({
  useSidebar: () => ({ isExpanded: state.isExpanded, toggleCollapse: vi.fn() }),
}));

afterEach(cleanup);

describe('sidebar role visibility', () => {
  it.each([
    ['EMPLOYEE', true, false, false],
    ['EMPLOYEE', false, false, false],
    ['MANAGER', true, true, false],
    ['MANAGER', false, true, false],
    ['ADMIN', true, true, true],
    ['ADMIN', false, true, true],
  ])('%s with expanded=%s keeps role-based navigation', (role, isExpanded, analytics, administration) => {
    state.role = role;
    state.isExpanded = isExpanded;
    const { container } = render(<MemoryRouter><Sidebar /></MemoryRouter>);
    expect(Boolean(container.querySelector('a[href="/analytics"]'))).toBe(analytics);
    expect(Boolean(container.querySelector('a[href="/administration"]'))).toBe(administration);
    expect(container.querySelector('a[href="/my-bookings"]')).toBeTruthy();
  });
});
