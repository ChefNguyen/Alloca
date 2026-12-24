import { useId, useState } from 'react';
import { Plus, X } from 'lucide-react';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AttendeeProps {
  disabled: boolean;
  limit: number;
  invitationsEnabled: boolean;
  attendees: string[];
  setAttendees: (addresses: string[]) => void;
  email: string;
  setEmail: (email: string) => void;
}

export function ReservationAttendees({
  disabled, limit, invitationsEnabled, attendees, setAttendees, email, setEmail,
}: AttendeeProps) {
  const id = useId();
  const full = attendees.length >= limit;
  const [error, setError] = useState('');

  const addAttendee = () => {
    if (full || disabled) return;
    const address = email.trim().toLowerCase();
    if (!emailPattern.test(address)) {
      setError('Enter a valid email address.');
      return;
    }
    if (attendees.some(attendee => attendee.toLowerCase() === address.toLowerCase())) {
      setError('This attendee is already on the list.');
      return;
    }
    setAttendees([...attendees, address]);
    setEmail('');
    setError('');
  };

  return <div className="reservation-form-row">
    <label htmlFor={id}>Attendees</label>
    <div className="reservation-field-group">
      <div className="reservation-attendee-entry">
        <input id={id} value={email} type="text" inputMode="email" autoComplete="email"
          aria-describedby={`${id}-note`} aria-invalid={Boolean(error)} placeholder="name@example.com"
          disabled={disabled || full} maxLength={254} onChange={event => { setEmail(event.target.value); setError(''); }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); addAttendee(); }
          }} />
        <button type="button" className="planner-button" disabled={disabled || full || !email.trim()} onClick={addAttendee}>
          <Plus size={16} aria-hidden="true" /> Add guest
        </button>
      </div>
      {error && <p role="alert" className="reservation-attendee-error">{error}</p>}
      {attendees.length > 0 && <ul className="reservation-attendee-list" aria-label="Guests">
        {attendees.map(address => <li key={address}>
          <span>{address}</span>
          <button type="button" aria-label={`Remove ${address}`} disabled={disabled}
            onClick={() => { setAttendees(attendees.filter(item => item !== address)); setError(''); }}>
            <X size={14} aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
      <p id={`${id}-note`} className="reservation-note">
        {attendees.length}/{limit} guests · {full ? 'Guest limit reached. ' : email.trim() && !error ? 'Press Enter to add this guest. ' : ''}
        {invitationsEnabled ? 'Guests receive calendar invitations and cancellation emails.' : 'Guests are saved without email invitations.'}
      </p>
    </div>
  </div>;
}
