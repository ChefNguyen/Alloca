# Schedule demo data

## Goal

Provide English resource names and a room that can be booked on any day for Schedule demonstrations.

## In scope

- Rename the six known Tower A demo resources while preserving their IDs and references.
- Add a dedicated demo room with an 08:00–18:00 Vietnam-time schedule every day.

## Out of scope

- Deleting existing resources, bookings, accounts or schedules.
- Inserting test bookings or overwriting operating hours on existing resources.

## Acceptance criteria

- The old and new fixture names are checked so reruns preserve IDs and a different dataset stops the seed transaction.
- The added room is available on all seven ISO weekdays, with no generated bookings.
- Verify the resource names, next free slots and booking count after the database write.
