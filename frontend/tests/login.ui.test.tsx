import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Login } from '../src/pages/Login';
import { ApiError } from '../src/lib/api';

const authMock = vi.hoisted(() => ({
  login: vi.fn(),
}));

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ login: authMock.login }),
}));

beforeEach(() => {
  authMock.login.mockReset();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.colorScheme = '';
  localStorage.clear();
});

afterEach(cleanup);

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<p>Workspace Home</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Login page split-panel redesign', () => {
  it('renders the full-height left visual panel without status dots and the right sign-in studio', () => {
    renderLogin();

    expect(screen.getByRole('complementary', { name: 'AllocaSpace workspace preview' })).toBeTruthy();
    expect(screen.getByAltText(/sunlit modern meeting room/i)).toBeTruthy();
    expect(screen.queryByText('Available')).toBeNull();
    expect(screen.queryByText('Partial')).toBeNull();
    expect(screen.queryByText('Booked')).toBeNull();

    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByLabelText('Username')).toBeTruthy();
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('password');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
  });

  it('toggles password visibility and reports Caps Lock state on the password input', async () => {
    const user = userEvent.setup();
    renderLogin();

    const passwordInput = screen.getByLabelText('Password');
    const toggle = screen.getByRole('button', { name: 'Show password' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    await user.click(toggle);
    expect(passwordInput.getAttribute('type')).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide password' }).getAttribute('aria-pressed')).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput.getAttribute('type')).toBe('password');

    fireEvent.keyDown(passwordInput, { key: 'A', modifierCapsLock: true });
    expect(await screen.findByText('Caps Lock is on')).toBeTruthy();

    fireEvent.blur(passwordInput);
    await waitFor(() => expect(screen.queryByText('Caps Lock is on')).toBeNull());
  });

  it('switches light and dark theme directly from the sign-in header bar', async () => {
    const user = userEvent.setup();
    renderLogin();

    const themeButton = screen.getByRole('button', { name: /switch to (dark|light) theme/i });
    await user.click(themeButton);
    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('trims username, disables button while submitting, and navigates to home on success', async () => {
    let resolveLogin!: () => void;
    authMock.login.mockImplementation(
      () => new Promise<void>(resolve => { resolveLogin = resolve; }),
    );
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText('Username'), '  alice.nguyen  ');
    await user.type(screen.getByLabelText('Password'), 'Secret@123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const pendingButton = screen.getByRole('button', { name: 'Signing in…' });
    expect((pendingButton as HTMLButtonElement).disabled).toBe(true);
    expect(authMock.login).toHaveBeenCalledWith('alice.nguyen', 'Secret@123');

    resolveLogin();
    await waitFor(() => expect(screen.getByText('Workspace Home')).toBeTruthy());
  });

  it('displays API error messages and fallback errors inside an alert region', async () => {
    authMock.login.mockRejectedValueOnce(
      new ApiError(401, { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' }),
    );
    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText('Username'), 'alice');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Invalid username or password.');

    authMock.login.mockRejectedValueOnce(new Error('Network down'));
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Sign in failed. Please try again.');
    });
  });
});
