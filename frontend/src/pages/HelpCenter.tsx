import { useState } from 'react';
import { ArrowUpRight, ChevronDown, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Reveal } from '@/components/layout/WorkspaceMotion';

const answers = [
  {
    question: 'How do I reserve a space?',
    text: 'Open Schedule, choose a date and select a green slot. Check the resource and times in the reservation form before you confirm.',
    to: '/', label: 'Open Schedule',
  },
  {
    question: 'Why is a time slot unavailable?',
    text: 'A slot may already be reserved, fall outside the resource’s operating hours, or belong to a suspended resource. Use the Schedule legend to tell these states apart.',
    to: '/', label: 'Check availability',
  },
  {
    question: 'Where do I see my reservations?',
    text: 'Use My calendar to see reservations by day. Open Bookings to filter reservations by status and manage upcoming bookings.',
    to: '/my-calendar', label: 'Open My calendar',
  },
  {
    question: 'How do I cancel a reservation?',
    text: 'Open Bookings and find the reservation. If it can still be cancelled, choose Cancel and confirm the action.',
    to: '/my-bookings', label: 'Manage bookings',
  },
  {
    question: 'Which time zone does Alloca use?',
    text: 'Schedule and reservation times use Indochina Time (UTC+7), even if your device is set to another time zone.',
  },
];

const shortcuts = [
  { keys: ['Ctrl', 'K'], alternate: '⌘ K on Mac', label: 'Open page search' },
  { keys: ['↑', '↓'], label: 'Move through search results' },
  { keys: ['Enter'], label: 'Open the selected result' },
  { keys: ['Esc'], label: 'Close search or the account menu' },
];

export function HelpCenter() {
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const matches = answers.filter(({ question, text }) => `${question} ${text}`.toLowerCase().includes(search));

  return (
    <section className="planner-page workspace-help" aria-label="Help center">
      <Reveal className="planner-surface workspace-panel workspace-faq">
        <h2>Booking help</h2>
        <label className="workspace-faq-search">
          <Search size={18} aria-hidden="true" />
          <input type="search" aria-label="Search help articles" placeholder="Search answers" value={query}
            onChange={event => setQuery(event.target.value)} />
        </label>
        {matches.length ? matches.map(({ question, text, to, label }) => (
          <details key={question}>
            <summary>{question}<ChevronDown size={17} aria-hidden="true" /></summary>
            <p>{text}</p>
            {to && <Link to={to}>{label}<ArrowUpRight size={15} aria-hidden="true" /></Link>}
          </details>
        )) : <p role="status">No answers match “{query.trim()}”.</p>}
      </Reveal>

      <Reveal as="aside" index={1} className="planner-surface workspace-panel workspace-shortcuts" aria-labelledby="help-shortcuts">
        <h2 id="help-shortcuts">Keyboard shortcuts</h2>
        <dl>
          {shortcuts.map(({ keys, alternate, label }) => <div key={label}>
            <dt>{label}</dt>
            <dd>{keys.map(key => <kbd key={key}>{key}</kbd>)}{alternate && <small>{alternate}</small>}</dd>
          </div>)}
        </dl>
      </Reveal>
    </section>
  );
}
