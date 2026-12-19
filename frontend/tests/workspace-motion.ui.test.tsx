import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AnimatedMetric, Reveal, WorkspaceRoute } from '../src/components/layout/WorkspaceMotion';
import { WorkspaceSelection } from '../src/components/layout/WorkspaceSelection';
import { chartStart, popoverMotion, workspaceMotion } from '../src/lib/workspaceMotion';

const preference = vi.hoisted(() => ({ reduced: false }));
vi.mock('motion/react', async (importOriginal) => ({
  ...await importOriginal<typeof import('motion/react')>(),
  useReducedMotion: () => preference.reduced,
}));

afterEach(() => {
  cleanup();
  preference.reduced = false;
});

it('waits for the previous route to leave before mounting the incoming route', async () => {
  const route = (key: string) => <AnimatePresence mode="wait">
    <WorkspaceRoute key={key}><h1>{key}</h1></WorkspaceRoute>
  </AnimatePresence>;
  const { rerender } = render(route('Schedule'));
  rerender(route('My calendar'));
  expect(screen.queryByRole('heading', { name: 'My calendar' })).toBeNull();
  expect(screen.getByText('Schedule').closest('.workspace-route')?.hasAttribute('inert')).toBe(true);
  await screen.findByRole('heading', { name: 'My calendar' });
  expect(screen.queryByText('Schedule')).toBeNull();
});

it('uses a brief fade and renders the final count immediately for reduced motion', () => {
  preference.reduced = true;
  render(<Reveal index={4}><AnimatedMetric value={37.5} digits={1} suffix="%" index={0} /></Reveal>);
  const card = screen.getByText('37.5%').parentElement!;
  expect(card.style.filter).toBe('');
  expect(card.style.transform).toBe('');
  expect(card.textContent).toBe('37.5%');
  expect(card.querySelector('[aria-hidden]')).toBeNull();
  expect(popoverMotion(true).initial).toEqual({ opacity: 0 });
  expect(popoverMotion(true).transition.duration).toBe(workspaceMotion.reduced);
});

it('keeps the full route and chart sequence within the motion budget', () => {
  expect(popoverMotion(false).initial).toEqual({ opacity: 0, scale: 0.96 });
  expect(workspaceMotion.exit + workspaceMotion.route + chartStart + workspaceMotion.chart).toBeLessThanOrEqual(1.5);
});

it('leaves a single selected tab and supports keyboard activation with reduced motion', async () => {
  preference.reduced = true;
  function TestSelection() {
    const [value, setValue] = useState<'one' | 'two'>('one');
    return <WorkspaceSelection label="Test sections" value={value} onChange={setValue}
      options={[{ key: 'one', label: 'First section' }, { key: 'two', label: 'Second section' }]} />;
  }
  const user = userEvent.setup();
  render(<TestSelection />);
  const second = screen.getByRole('button', { name: 'Second section' });
  second.focus();
  await user.keyboard('{Enter}');
  expect(screen.getAllByRole('button', { pressed: true })).toEqual([second]);
  expect(second.querySelector('.workspace-selection-indicator')).toBeTruthy();
  expect(second.style.transform).toBe('');
});
