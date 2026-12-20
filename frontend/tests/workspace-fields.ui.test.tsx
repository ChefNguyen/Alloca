import { useState } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { WorkspaceDate, WorkspaceSelect } from '../src/components/layout/WorkspaceFields';
import { ResourceScheduleModal } from '../src/components/admin/ResourceScheduleModal';
import { replaceSchedules } from '../src/services/resourceApi';

vi.mock('../src/services/resourceApi', () => ({
  getSchedules: vi.fn(async () => []), replaceSchedules: vi.fn(async () => []),
}));

afterEach(cleanup);

it('opens the themed dropdown from the keyboard and applies an enabled option', async () => {
  function Example() {
    const [room, setRoom] = useState('a');
    return <WorkspaceSelect aria-label="Room" value={room} onChange={event => setRoom(event.target.value)}>
      <option value="a">Atlas</option><option value="b" disabled>Closed</option><option value="c">Cedar</option>
    </WorkspaceSelect>;
  }
  const user = userEvent.setup();
  render(<Example />);
  const trigger = screen.getByRole('button', { name: 'Room' });
  trigger.focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('menuitemradio', { name: 'Closed' }).getAttribute('aria-disabled')).toBe('true');
  await user.click(screen.getByRole('menuitemradio', { name: 'Cedar' }));
  expect(trigger.textContent).toBe('Cedar');
});

it('renders optgroup labels with group styling and selects grouped options', async () => {
  function Example() {
    const [category, setCategory] = useState('');
    return <WorkspaceSelect aria-label="Category" value={category} onChange={event => setCategory(event.target.value)}>
      <option value="">All categories</option>
      <optgroup label="By department">
        <option value="eng">Engineering</option>
        <option value="sales">Sales</option>
      </optgroup>
    </WorkspaceSelect>;
  }
  const user = userEvent.setup();
  render(<Example />);
  const trigger = screen.getByRole('button', { name: 'Category' });
  await user.click(trigger);
  const groupLabel = screen.getByText('By department');
  expect(groupLabel.className).toContain('workspace-select-group');
  await user.click(screen.getByRole('menuitemradio', { name: 'Engineering' }));
  expect(trigger.textContent).toBe('Engineering');
});

it('selects a day in the workspace calendar and keeps days outside the range disabled', async () => {
  function Example() {
    const [date, setDate] = useState('2030-06-10');
    return <WorkspaceDate aria-label="Date" value={date} min="2030-06-10" max="2030-06-20"
      onChange={event => setDate(event.target.value)} />;
  }
  const user = userEvent.setup();
  render(<Example />);
  const trigger = screen.getByRole('button', { name: 'Date' });
  await user.click(trigger);
  expect((screen.getByRole('button', { name: '9 Jun 2030' }) as HTMLButtonElement).disabled).toBe(true);
  await user.click(screen.getByRole('button', { name: '11 Jun 2030' }));
  expect(trigger.textContent).toBe('11 Jun 2030');
});

it('rejects a malformed operating time before sending the form', async () => {
  const user = userEvent.setup();
  render(<ResourceScheduleModal resource={{ id: 'room', name: 'Atlas', type: 'ROOM', status: 'AVAILABLE', capacity: 6,
    zone: null, department: null, mapPosition: null, description: null, utilizationThreshold: 80 }} onClose={vi.fn()} onSaved={vi.fn()} />);
  const start = await screen.findByRole('textbox', { name: 'Monday window 1 start' });
  const save = screen.getByRole('button', { name: 'Save Hours' });
  await user.clear(start);
  await user.type(start, '29:00');
  await user.click(save);
  expect(screen.getByText('Use a 24-hour time such as 08:30.')).toBeTruthy();
  expect(replaceSchedules).not.toHaveBeenCalled();
  await user.clear(start);
  await user.type(start, '08:30');
  await user.click(save);
  expect(replaceSchedules).toHaveBeenCalledWith('room', expect.arrayContaining([
    { dayOfWeek: 'MONDAY', startTime: '08:30', endTime: '18:00' },
  ]));
});
