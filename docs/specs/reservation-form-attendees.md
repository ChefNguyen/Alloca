# Reservation guests

## Goal
Record guests on room bookings.

## In scope
- Preserve the requester and delegated owner picker. The owner uses one seat. Rooms accept up to the remaining capacity and at most 50 additional guest addresses. Validate format, duplicates and owner address on the server.
- Persist normalized addresses atomically with the booking. Return addresses only in authorized booking details. Include guests in idempotency matching, independent of order and case.

## Out of scope
Email delivery, calendar invitations, RSVP tracking, contact lookup, recurring events and changing booking ownership.

## Acceptance criteria
- Reject malformed, repeated, over-capacity, owner and non-room guests. Existing requests with no guests keep working.
- Authorized users can read saved guests in booking details. List responses omit guest addresses.
- The owner can cancel a booking with saved guests.
