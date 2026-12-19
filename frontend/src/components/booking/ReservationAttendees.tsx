import { useId, useState } from 'react';
import { Plus, X } from 'lucide-react';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ReservationAttendees({ disabled }: { disabled: boolean }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [attendees, setAttendees] = useState<string[]>([]);
  const [error, setError] = useState('');

  const addAttendee = () => {
    const address = email.trim();
    if (!emailPattern.test(address)) {
      setError('Enter a valid email address.');
      return;
    }
    if (attendees.some(attendee => attendee.toLowerCase() === address.toLowerCase())) {
      setError('This attendee is already on the list.');
      return;
    }
    setAttendees(previous => [...previous, address]);
    setEmail('');
    setError('');
  };

  return <div className="reservation-form-row">
    <label htmlFor={id}>Attendees</label>
    <div className="reservation-field-group">
      <div className="reservation-attendee-entry">
        <input id={id} value={email} type="text" inputMode="email" autoComplete="email"
          aria-describedby={`${id}-note`} aria-invalid={Boolean(error)} placeholder="name@example.com"
          disabled={disabled} maxLength={254} onChange={event => { setEmail(event.target.value); setError(''); }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); addAttendee(); }
          }} />
        <button type="button" className="planner-button" disabled={disabled || !email.trim()} onClick={addAttendee}>
          <Plus size={16} aria-hidden="true" /> Add guest
        </button>
      </div>
      {error && <p role="alert" className="reservation-attendee-error">{error}</p>}
      {attendees.length > 0 && <ul className="reservation-attendee-list" aria-label="Attendee draft">
        {attendees.map(address => <li key={address}>
          <span>{address}</span>
          <button type="button" aria-label={`Remove ${address}`} disabled={disabled}
            onClick={() => { setAttendees(previous => previous.filter(item => item !== address)); setError(''); }}>
            <X size={14} aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
      <p id={`${id}-note`} className="reservation-note">Draft only. Attendees are not saved or invited yet.</p>
    </div>
  </div>;
}
