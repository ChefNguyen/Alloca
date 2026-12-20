import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { HelpCenter } from '../src/pages/HelpCenter';
import { Profile } from '../src/pages/Profile';
import { useWorkspaceReducedMotion } from '../src/lib/workspaceMotionPreference';

const auth = vi.hoisted(() => ({
  user: { id: 'employee', fullName: 'Test User', username: 'test-user', email: 'test@example.test', role: 'EMPLOYEE', isActive: true },
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
}));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => auth }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.colorScheme = '';
  vi.clearAllMocks();
});

it('applies theme changes at the document root and keeps the selection when Profile remounts', async () => {
  const user = userEvent.setup();
  const profile = render(<Profile />);
  const root = document.documentElement;
  await user.click(screen.getByRole('button', { name: 'Dark', exact: true }));
  expect(root.dataset.theme).toBe('dark');
  expect(root.style.colorScheme).toBe('dark');
  expect(localStorage.getItem('alloca-theme')).toBe('dark');
  profile.unmount();
  render(<Profile />);
  expect(screen.getByRole('button', { name: 'Dark', exact: true }).getAttribute('aria-pressed')).toBe('true');
  await user.click(screen.getByRole('button', { name: 'Light', exact: true }));
  expect(root.style.colorScheme).toBe('light');
  await user.click(screen.getByRole('button', { name: 'System', exact: true }));
  expect(root.dataset.theme).toBe('system');
  expect(root.style.colorScheme).toBe('');
});

it('updates validated profile data and renders the role as read only', async () => {
  auth.updateProfile.mockResolvedValue(undefined);
  render(<Profile />);
  const profile = within(screen.getByRole('form', { name: 'Edit profile' }));
  const name = profile.getByRole('textbox', { name: 'Full name' });
  const save = profile.getByRole('button', { name: 'Save changes' });
  expect((save as HTMLButtonElement).disabled).toBe(true);
  expect((profile.getByLabelText('Role') as HTMLInputElement).readOnly).toBe(true);
  fireEvent.change(name, { target: { value: '  ' } });
  fireEvent.click(save);
  expect(profile.getByRole('status').textContent).toBe('Full name is required.');
  expect(auth.updateProfile).not.toHaveBeenCalled();
  fireEvent.change(name, { target: { value: ' Updated User ' } });
  fireEvent.click(save);
  await profile.findByText('Profile updated.');
  expect(auth.updateProfile).toHaveBeenCalledWith({ fullName: 'Updated User', email: 'test@example.test' });
});

it('persists reduced motion and applies the toggle to the open workspace', async () => {
  function Observer() {
    return <output aria-label="Effective motion">{useWorkspaceReducedMotion() ? 'Reduced' : 'Standard'}</output>;
  }
  const user = userEvent.setup();
  const initial = render(<><Profile /><Observer /></>);
  await user.click(screen.getByRole('switch', { name: 'Reduce motion' }));
  expect(screen.getByLabelText('Effective motion').textContent).toBe('Reduced');
  initial.unmount();
  render(<><Profile /><Observer /></>);
  expect((screen.getByRole('switch', { name: 'Reduce motion' }) as HTMLInputElement).checked).toBe(true);
  await user.click(screen.getByRole('switch', { name: 'Reduce motion' }));
  expect(screen.getByLabelText('Effective motion').textContent).toBe('Standard');
});

it('filters help answers and opens a result with a link to the relevant page', async () => {
  const user = userEvent.setup();
  render(<MemoryRouter><HelpCenter /></MemoryRouter>);
  const search = screen.getByRole('searchbox', { name: 'Search help articles' });
  await user.type(search, 'cancel');
  expect(screen.queryByText('How do I reserve a space?')).toBeNull();
  await user.click(screen.getByText('How do I cancel a reservation?'));
  expect(screen.getByRole('link', { name: 'Manage bookings' }).getAttribute('href')).toBe('/my-bookings');
  await user.clear(search);
  await user.type(search, 'unknown phrase');
  expect(screen.getByRole('status').textContent).toContain('No answers match');
});
