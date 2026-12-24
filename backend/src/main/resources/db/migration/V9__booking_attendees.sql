-- One row per guest doubles as the delivery queue. Cancellation follows the booking state.
create table booking_attendees (
    booking_id uuid not null references bookings(id) on delete cascade,
    email varchar(254) not null,
    delivery_enabled boolean not null,
    invited_at timestamptz,
    cancelled_at timestamptz,
    lease_id uuid,
    attempts integer not null default 0,
    next_attempt_at timestamptz not null default now(),
    primary key (booking_id, email)
);
create index idx_attendee_delivery on booking_attendees(next_attempt_at, booking_id)
    where delivery_enabled and cancelled_at is null and attempts < 5;
