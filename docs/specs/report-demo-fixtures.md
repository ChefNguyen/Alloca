# Demo fixtures for report screenshots

## Goal

Populate the Alloca development workspace for a web demo and screenshots, including the resource directory, floor map, team schedule, personal booking history, and analytics.

## In scope

- Reuse the existing demo accounts and their Engineering, Marketing, and Sales departments.
- Add four location groups with rooms, desks, and equipment. Give every resource a description, capacity, department, and utilization threshold. Show a suspended resource with a maintenance description.
- Show available, partly booked, and fully booked spaces together in the Studio Wing schedule. Serve the existing floor plan with the frontend so reservation details can show the room location without external image storage.
- Populate current and upcoming schedules and all three historical report periods with reservations, status history, in-app notifications, and sample attendees for room bookings.
- Exercise employee self-booking, manager delegation, and admin access through the live API. Reconcile utilization, trends, and CSV against persisted bookings.

## Out of scope

- Deleting, renaming, or resetting existing records or accounts.
- Changes to app permissions, application behavior, external notifications, or deployment.

## Acceptance criteria

- `run-dev-seed.sh --workspace` applies the fixtures in one transaction after the basic seed. The fixture script checks the expected demo account IDs. Repeating it on the same date does not duplicate resources, bookings, or attendees.
- Studio Wing has the three availability states on a future day in a fresh demo. Marker coordinates fit within the bundled map. Attendees use sample addresses and have email delivery disabled.
- Completed and cancelled history stays visible in personal views. Schedule shows occupied and open times, and booking history and notifications agree with the reservation status.
- Admin sees all departments. A manager sees the owning department in analytics and can book for a teammate. An employee can manage their own bookings and receives an access denial from analytics.
- Actual bookings yield nonzero reports for 7, 30, and 90 days. The per-resource totals and CSV reconcile with the database.

## Verification

Run `./backend/scripts/run-dev-seed.sh --workspace` against a migrated development database. To apply [report-demo-seed.sql](../../backend/scripts/report-demo-seed.sql) directly after the basic seed, use `psql -X -v ON_ERROR_STOP=1 --single-transaction -f backend/scripts/report-demo-seed.sql`.

With the frontend and backend running locally, run `node frontend/tests/report-demo-live-smoke.ts` from the repository root. The test uses the documented development accounts and cancels the reservations it creates. The cancelled rows remain visible in booking history.
