# Monthly Schedule demo data

## Goal

Populate the deployed Schedule with varied room reservations across 30 consecutive dates for demonstrations.

## In scope

- Use the existing Lotus B, Lotus C, Bamboo A and dedicated demo accounts on Alloca Demo Campus.
- Preview, apply and verify a batch through the deployed booking API. Accept a start date in Vietnam time and allow shorter runs near the booking horizon.
- Leave 09:00 open at Lotus B and fill Lotus C on selected Sundays. Use varied hours and booking titles marked `[Demo Schedule 30d]`.

## Out of scope

- Automatic seeding on release, database access, changes to accounts or schedules, edits or cancellations of existing reservations, and guest invitations.

## Acceptance criteria

- Applying requires an explicit flag. The planner refuses missing fixtures, outside-hours or out-of-horizon reservations, and overlaps before creating new bookings.
- An identical run skips matching reservations, including those since cancelled. Writes use deterministic idempotency keys so retries reuse the original request.
- Verification reports persisted reservations, cancellations, and how many dates still have active or completed demo bookings.
